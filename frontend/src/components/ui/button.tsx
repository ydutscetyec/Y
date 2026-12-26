import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import { cn } from "@/lib/cn";

export const buttonStyles = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-semibold disabled:cursor-not-allowed disabled:opacity-55 aria-busy:cursor-progress",
  {
    variants: {
      variant: {
        primary: "key bg-blue text-white [--key-edge:#081b49] hover:bg-navy",
        light: "key bg-white text-navy [--key-edge:#a9b8d6] hover:bg-sky",
        outline: "key border border-line bg-white text-navy [--key-edge:var(--color-line)] hover:border-faint/60 hover:bg-soft",
        ghostDark: "key border border-white/35 bg-deep text-white [--key-edge:rgb(255_255_255/0.28)] hover:border-white/70 hover:bg-navy",
        quiet: "text-navy transition-colors duration-150 hover:bg-sky",
        danger: "key bg-bad text-white [--key-edge:#7a130d] hover:bg-[#9b1f18]",
      },
      size: { sm: "h-9 px-3.5 text-sm", md: "h-11 px-5 text-[0.95rem]", lg: "h-13 px-7 text-base", icon: "size-11" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = React.ComponentProps<"button"> & VariantProps<typeof buttonStyles> & { asChild?: boolean; loading?: boolean };

export function Button({ className, variant, size, asChild, loading, disabled, children, ...rest }: Props) {
  if (asChild) return <Slot.Root className={cn(buttonStyles({ variant, size }), className)} {...rest}>{children}</Slot.Root>;
  return (
    <button type="button" className={cn(buttonStyles({ variant, size }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
