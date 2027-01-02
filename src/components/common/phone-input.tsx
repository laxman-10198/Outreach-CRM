"use client";

import { useMemo, useState } from "react";
import { AsYouType, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DEFAULT_PHONE_COUNTRY, isPhoneOk, joinPhone, phoneCountries, splitPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

export { isPhoneOk };

/**
 * Phone field with a searchable country picker (flag + calling code). Saves numbers as +919876543210.
 * An invalid number shows an error under the field; use isPhoneOk to block saving.
 */
export function PhoneInput({
  value,
  onChange,
  id,
  placeholder,
  defaultCountry = DEFAULT_PHONE_COUNTRY,
  disabled,
  showError = true,
  className,
}: {
  value: string | undefined | null;
  onChange: (v: string) => void;
  id?: string;
  placeholder?: string;
  defaultCountry?: CountryCode;
  disabled?: boolean;
  showError?: boolean;
  className?: string;
}) {
  const initial = splitPhone(value ?? "", defaultCountry);
  const [country, setCountry] = useState<CountryCode>(initial.country);
  const [national, setNational] = useState(initial.national);
  const [open, setOpen] = useState(false);
  // The last value this field knows about (typed here or received). A different one from outside (form reset,
  // data loaded) replaces what's shown.
  const [synced, setSynced] = useState(value ?? "");
  if ((value ?? "") !== synced) {
    setSynced(value ?? "");
    const next = splitPhone(value ?? "", defaultCountry);
    setCountry(next.country);
    setNational(next.national);
  }

  const countries = phoneCountries();
  const current = useMemo(() => countries.find((c) => c.iso === country), [countries, country]);
  const emit = (c: CountryCode, n: string) => {
    const v = joinPhone(c, n);
    setSynced(v);
    onChange(v);
  };
  const invalid = showError && Boolean(national.replace(/\D/g, "")) && !isPhoneOk(value);

  return (
    <div className={className}>
      <div className="flex gap-1.5">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={<Button type="button" variant="outline" className="h-9 shrink-0 gap-1 px-2.5 font-normal" disabled={disabled} aria-label={`Country: ${current?.name ?? country}`} />}
          >
            <span className="text-base leading-none">{current?.flag}</span>
            <span className="text-sm tabular-nums">+{current?.code}</span>
            <ChevronDown className="size-3.5 opacity-60" />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-0">
            <Command>
              <CommandInput placeholder="Search country or code" />
              <CommandList className="max-h-64">
                <CommandEmpty>No country found.</CommandEmpty>
                {countries.map((c) => (
                  <CommandItem
                    key={c.iso}
                    value={`${c.name} +${c.code} ${c.code} ${c.iso}`}
                    data-checked={c.iso === country}
                    onSelect={() => {
                      setCountry(c.iso);
                      setOpen(false);
                      emit(c.iso, national);
                    }}
                  >
                    <span className="text-base leading-none">{c.flag}</span>
                    <span className="truncate">{c.name}</span>
                    <span className="ml-auto text-xs text-muted-foreground tabular-nums">+{c.code}</span>
                  </CommandItem>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          disabled={disabled}
          placeholder={placeholder ?? (country === "IN" ? "98765 43210" : "Phone number")}
          value={national}
          aria-invalid={invalid || undefined}
          onChange={(e) => {
            let text = e.target.value;
            let c = country;
            // A pasted number with its own code (+1 212…) switches the country.
            if (text.trim().startsWith("+")) {
              const p = parsePhoneNumberFromString(text);
              if (p?.country) {
                c = p.country;
                setCountry(c);
                text = new AsYouType(c).input(p.nationalNumber);
              }
            }
            setNational(text);
            emit(c, text);
          }}
          className={cn("min-w-0 flex-1", invalid && "border-rose-400")}
        />
      </div>
      {invalid && <p className="mt-1 text-xs text-rose-700">Not a valid {current?.name ?? ""} number.</p>}
    </div>
  );
}
