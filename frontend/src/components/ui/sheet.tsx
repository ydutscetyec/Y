"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { cn } from "@/lib/cn";

/** Side drawer for the cart and mobile menu; `side="center"` makes it a dialog. */
export function Sheet({ open, onOpenChange, title, side = "right", children, trigger, className }: {
  open?: boolean; onOpenChange?: (o: boolean) => void; title: string; side?: "right" | "left" | "center"; children: React.ReactNode; trigger?: React.ReactNode; className?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-deep/45 data-[state=closed]:animate-[fade_180ms_reverse_forwards] data-[state=open]:animate-[fade_200ms]" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cn(
            "fixed z-50 flex flex-col bg-white shadow-pop outline-none",
            side === "right" && "inset-y-0 right-0 w-full max-w-md data-[state=closed]:animate-[from-right_200ms_var(--ease-key)_reverse_forwards] data-[state=open]:animate-[from-right_280ms_var(--ease-key)]",
            side === "left" && "inset-y-0 left-0 w-[86vw] max-w-sm data-[state=closed]:animate-[from-left_200ms_var(--ease-key)_reverse_forwards] data-[state=open]:animate-[from-left_280ms_var(--ease-key)]",
            side === "center" && "left-1/2 top-1/2 max-h-[88dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg data-[state=open]:animate-[fade_200ms]",
            className,
          )}
        >
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <Dialog.Title className="text-h3">{title}</Dialog.Title>
            <Dialog.Close className="-mr-2 grid size-10 place-items-center rounded-md text-navy hover:bg-sky" aria-label="Close"><X className="size-5" /></Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
