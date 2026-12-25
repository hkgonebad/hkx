"use client";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarIcon } from "@/components/ui/icons";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";

interface DatePickerFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** date-fns format for display, defaults to "PPP" */
  displayFormat?: string;
  placeholder?: string;
  required?: boolean;
  helperText?: string;
}

export default function DatePickerField({
  label,
  value,
  onChange,
  displayFormat = "PPP",
  placeholder = "Pick a date",
  required,
  helperText,
}: DatePickerFieldProps) {
  return (
    <div className="space-y-2">
      <Label>
        {label}
        {required && " *"}
      </Label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className={cn(
              "w-full justify-start text-left font-normal",
              !value && "text-muted-foreground"
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {value ? format(parseISO(value), displayFormat) : placeholder}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={value ? parseISO(value) : undefined}
            onSelect={(d) => onChange(d ? format(d, "yyyy-MM-dd") : "")}
            autoFocus
          />
        </PopoverContent>
      </Popover>
      {helperText && (
        <p className="text-muted-foreground text-[10px]">{helperText}</p>
      )}
    </div>
  );
}
