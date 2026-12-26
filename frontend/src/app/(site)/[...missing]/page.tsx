import { notFound } from "next/navigation";
/** Sends unknown addresses to the styled 404 page with the site header and footer. */
export default function Page() {
  notFound();
}
