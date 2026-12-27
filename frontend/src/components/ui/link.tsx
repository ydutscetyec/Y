import NextLink from "next/link";
import { Pending } from "./nav-progress";

/**
 * A link that asks for its page when it is pressed, not when it scrolls into view.
 *
 * Next.js normally requests every page linked on the screen ahead of time. Our pages are
 * made on request, so that prepared nothing useful, and a single visit cost the small
 * server 12 to 36 extra pages, right when the customer was about to press something.
 */
export function Link({ children, ...props }: React.ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props}>{children}<Pending /></NextLink>;
}
