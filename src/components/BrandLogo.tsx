interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-7 w-7' }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="7" fill="currentColor" fillOpacity="0.16" />
      <path
        d="M9 8.5H23V12H13V15.2H20.5V18.7H13V23.5H9V8.5Z"
        fill="currentColor"
      />
      <circle cx="21.75" cy="21.75" r="2.25" fill="currentColor" />
    </svg>
  );
}
