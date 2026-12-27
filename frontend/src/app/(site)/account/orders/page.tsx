import { redirect } from "next/navigation";

/** The list has its own page now. Old links and emails still work. */
export default function Page() {
  redirect("/orders");
}
