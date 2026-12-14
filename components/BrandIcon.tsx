// The app's logo: a red apple in the sidebar and the browser tab (app/icon.png), a white apple on the login page.

/** the logo: a red apple (public/apple-red.svg) inside the app and in the browser tab; a white apple on the login page */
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
      src={variant === "white" ? "/apple-white.svg" : "/apple-red.svg"}
      alt=""
      width={size}
      height={size}
      className={`shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}
