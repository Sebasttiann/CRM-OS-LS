import { cx } from "./ui";

/** El logo del negocio o, si no ha subido uno, su inicial sobre el color de marca. */
export function BrandMark({ logo, initial, className }: { logo: string | null; initial: string; className?: string }) {
  if (logo) {
    // Fondo blanco fijo: muchos logos son oscuros y transparentes, y el menú lateral es oscuro.
    // eslint-disable-next-line @next/next/no-img-element -- es una "data URL" ya reducida
    return <img src={logo} alt="" className={cx("shrink-0 rounded-xl bg-white object-contain p-0.5", className)} />;
  }
  return (
    <span aria-hidden="true" className={cx("grid shrink-0 place-items-center rounded-xl bg-brand font-bold text-brand-fg", className)}>
      {initial}
    </span>
  );
}
