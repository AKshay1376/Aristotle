import type { SVGProps } from 'react'

export type IconName = 'spark' | 'page' | 'arrow' | 'bookmark' | 'message' | 'send' | 'globe'

type IconProps = SVGProps<SVGSVGElement> & { name: IconName }

export default function Icon({ name, ...props }: IconProps) {
  const shared = {
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.7,
  }

  const shapes: Record<IconName, React.ReactNode> = {
    spark: <path d="m12 2 1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2Zm7 14 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z" />,
    page: <><path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" /><path d="M14 3.5V8h4M9 12h6M9 16h6" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    bookmark: <path d="M7 4.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V5.5a1 1 0 0 1 1-1Z" />,
    message: <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v10a2.5 2.5 0 0 1-2.5 2.5H9l-5 3V5.5Z" />,
    send: <><path d="m3 11 18-8-8 18-2.3-7.7L3 11Z" /><path d="M10.7 13.3 21 3" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c-2.2 2.5-3.3 5.5-3.3 9s1.1 6.5 3.3 9c2.2-2.5 3.3-5.5 3.3-9S14.2 5.5 12 3Z" /></>,
  }

  return <svg aria-hidden="true" viewBox="0 0 24 24" {...shared} {...props}>{shapes[name]}</svg>
}
