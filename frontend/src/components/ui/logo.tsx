import { brand } from "@/lib/brand";

export function Logo({ dark = false, height = 32 }: { dark?: boolean; height?: number }) {
  const { onLight, onDark, ratio } = brand.logo;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={dark ? onDark : onLight} alt={brand.name} width={Math.round(height * ratio)} height={height} style={{ height, width: "auto" }} />;
}
