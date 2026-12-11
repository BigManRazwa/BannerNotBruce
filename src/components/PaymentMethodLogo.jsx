/**
 * Official Indonesian payment brand SVG logos stored locally in /public/payment-logos/
 * (curated from idn-finlogos — Bank Indonesia QRIS, GoPay, BCA, BNI, BRI, Mandiri, PermataBank).
 */

const LOGO_FILES = {
  qris: { src: '/payment-logos/qris.svg', alt: 'QRIS' },
  gopay: { src: '/payment-logos/gopay.svg', alt: 'GoPay' },
  bca_va: { src: '/payment-logos/bca.svg', alt: 'BCA' },
  bni_va: { src: '/payment-logos/bni.svg', alt: 'BNI' },
  bri_va: { src: '/payment-logos/bri.svg', alt: 'BRI' },
  mandiri_bill: { src: '/payment-logos/mandiri.svg', alt: 'Mandiri' },
  permata_va: { src: '/payment-logos/permata.svg', alt: 'PermataBank' },
}

export default function PaymentMethodLogo({ method, size = 'md', className = '' }) {
  const entry = LOGO_FILES[method]
  if (!entry) {
    return (
      <span className={`mt-brand-logo mt-brand-logo--${size} mt-brand-logo--fallback ${className}`.trim()}>
        {String(method || 'PAY').replace(/_/g, ' ').slice(0, 7).toUpperCase()}
      </span>
    )
  }

  return (
    <span
      className={`mt-brand-logo mt-brand-logo--${size} ${className}`.trim()}
      title={entry.alt}
    >
      <img src={entry.src} alt={entry.alt} loading="lazy" draggable={false} />
    </span>
  )
}
