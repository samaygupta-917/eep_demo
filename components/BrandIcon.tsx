// The app's logo: a red apple in the sidebar and the browser tab (app/icon.png), a white apple on the login page.

/** the logo: an orange apple (public/icon_orange.svg) inside the app and in the browser tab; a white apple (public/icon_white.svg) on the login page */
export function BrandLogo({
  size = 36,
  className = "",
  variant = "red",
}: {
  size?: number;
  className?: string;
  variant?: "red" | "white";
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={variant === "white" ? "/icon_white.svg" : "/icon_orange.svg"}
      alt=""
      width={size}
      height={size}
      className={`shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}
