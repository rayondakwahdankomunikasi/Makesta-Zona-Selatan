export const EVENT_LOGO_URL =
  '/assets/aistudio/PROJECT_MAKESTA_IPPNU_MALAUSMA_28_6359e1c8.png';

export function BrandMark({
  className = 'h-9 w-9',
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <img
      src={EVENT_LOGO_URL}
      alt="Logo Makesta Zona Selatan Majalengka"
      className={`object-contain shrink-0 ${inverted ? 'logo-outline-white' : ''} ${className}`}
    />
  );
}
