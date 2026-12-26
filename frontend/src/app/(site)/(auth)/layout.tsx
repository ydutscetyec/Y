import Image from "next/image";
import render from "../../../../public/renders/gallery-4.webp";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid border-t border-line lg:min-h-[44rem] lg:grid-cols-2">
      <div className="grid place-items-center px-5 py-14 sm:px-10">{children}</div>
      <div className="hidden place-items-center bg-[#dfe9cf] p-12 lg:grid"><Image src={render} alt="" sizes="45vw" className="w-full max-w-xl" /></div>
    </div>
  );
}
