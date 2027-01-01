import { MessageSquare } from '@/components/icons';

/**
 * The meeting and what the employees are asked, in the style of the squares on
 * Home. The employees and the owner see the same card. Each text takes its own
 * direction, whatever the page around it is in: Kurdish starts from the right.
 */
export function RoomCard({ title, question }: { title: string; question: string }) {
  return (
    <div
      dir="auto"
      className="relative overflow-hidden rounded-2xl bg-linear-to-b from-[#b73235] to-[#92211f] p-5 text-white shadow-sm [font-synthesis:none] sm:p-8"
    >
      <MessageSquare
        aria-hidden
        strokeWidth={1.5}
        className="pointer-events-none absolute -bottom-8 -end-6 size-36 opacity-10 sm:size-48"
      />
      <h1 className="relative text-[1.75rem] font-bold leading-snug [overflow-wrap:anywhere] sm:text-4xl sm:leading-snug">{title}</h1>
      {question && (
        <p
          dir="auto"
          className="relative mt-2 whitespace-pre-wrap text-lg leading-loose text-white/95 [overflow-wrap:anywhere] sm:mt-3 sm:text-xl sm:leading-loose"
        >
          {question}
        </p>
      )}
    </div>
  );
}
