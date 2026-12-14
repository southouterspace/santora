// The trust badge row from the spec image: icons with titles, no captions underneath.

const ICONS = {
  testing: (
    <>
      <path d="M6 18h8" />
      <path d="M3 22h18" />
      <path d="M14 22a7 7 0 1 0 0-14h-1" />
      <path d="M9 14h2" />
      <path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z" />
      <path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3" />
    </>
  ),
  transparency: (
    <>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  quality: (
    <>
      <path d="M9.94 14.06 4.5 12l5.44-2.06L12 4.5l2.06 5.44L19.5 12l-5.44 2.06L12 19.5Z" />
      <path d="M19 3v4M17 5h4M5 17v4M3 19h4" />
    </>
  ),
  research: (
    <>
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </>
  ),
}

const BADGES: Array<{ key: keyof typeof ICONS; title: string }> = [
  { key: "testing", title: "Third-Party Testing" },
  { key: "transparency", title: "Ingredient Transparency" },
  { key: "quality", title: "Quality Verification" },
  { key: "research", title: "Research & Innovation" },
]

export function TrustBadges() {
  return (
    <section aria-label="Our standards" className="border-t border-gray-200 bg-white">
      <ul className="mx-auto grid max-w-5xl grid-cols-2 gap-x-4 gap-y-8 px-4 py-10 sm:grid-cols-4">
        {BADGES.map((b) => (
          <li key={b.key} className="flex flex-col items-center gap-3 text-center">
            <span className="flex size-16 items-center justify-center rounded-full border-2 border-brand-700 text-brand-700">
              <svg
                viewBox="0 0 24 24"
                className="size-8"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {ICONS[b.key]}
              </svg>
            </span>
            <span className="text-sm font-semibold text-gray-900">{b.title}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
