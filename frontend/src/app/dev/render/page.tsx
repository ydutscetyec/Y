import { notFound } from "next/navigation";
import { RenderLab } from "./lab";

export const metadata = { robots: { index: false } };
/** Product photography. `node scripts/render-products.mjs` screenshots this page; it does not exist in production. */
export default function Page() {
  if (process.env.NODE_ENV === "production" && process.env.RENDER_LAB !== "1") notFound();
  return <RenderLab />;
}
