// The TYG book-and-flame logo, in a rounded tile.
// Light mode: the cream logo would blend into the cream page, so the cut-out
// mark sits on a warm peach tile. Dark mode: the original cream tile, which
// stands out on black (with a soft halo where `glow` is set).
import Image from "next/image";

export default function AppLogo({
  size,
  className = "",
  glow = false,
}: {
  size: "md" | "lg";
  className?: string;
  glow?: boolean;
}) {
  const box = size === "lg" ? "w-24 h-24 rounded-3xl" : "w-16 h-16 rounded-2xl";
  const px = size === "lg" ? 96 : 64;
  return (
    <div className={className}>
      <div
        className={`dark:hidden mx-auto ${box} bg-linear-to-br from-[#fde4d6] to-[#f4b393] ring-1 ring-[#dc7242]/25 shadow-lg shadow-[#dc4922]/20`}
      >
        <Image src="/logo-mark.png" alt="TYG logo" width={px} height={px} priority className={box} />
      </div>
      <Image
        src="/logo.png"
        alt="TYG logo"
        width={px}
        height={px}
        priority
        className={`hidden dark:block mx-auto ${box} shadow-lg ${glow ? "glow-halo" : ""}`}
      />
    </div>
  );
}
