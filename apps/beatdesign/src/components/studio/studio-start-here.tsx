import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import { cn } from '@/lib/utils';

type StudioStartHereIdea = {
  className: string;
  src: string;
  titleKey: string;
};

const STUDIO_START_HERE_IDEAS: StudioStartHereIdea[] = [
  {
    className:
      'left-0 top-[18px] size-[90px] rotate-[-8deg] rounded-[14px] sm:left-[22px] sm:top-[14px] sm:size-[132px]',
    src: '/app/create-thumb-forest.webp',
    titleKey: 'ideas.cinematicLandscape',
  },
  {
    className:
      'left-[82px] top-[2px] size-[102px] rotate-[3deg] rounded-[17px] sm:left-[134px] sm:top-0 sm:size-[132px]',
    src: '/app/create-thumb-character.webp',
    titleKey: 'ideas.editorialCharacter',
  },
  {
    className:
      'left-[172px] top-[10px] size-[96px] rounded-full sm:left-[250px] sm:top-[4px] sm:size-[126px]',
    src: '/app/create-thumb-texture.webp',
    titleKey: 'ideas.materialStudy',
  },
  {
    className:
      'right-0 top-[16px] size-[98px] rotate-[6deg] rounded-[14px] sm:right-[6px] sm:top-[12px] sm:size-[128px]',
    src: '/app/create-thumb-mask.webp',
    titleKey: 'ideas.surrealFashionFilm',
  },
];

export function StudioStartHere() {
  const t = useTranslations('AppShell.studio.startHere');

  return (
    <div className="pointer-events-none select-none w-[min(94vw,620px)] text-center">
      <div
        aria-label={t('ideasLabel')}
        className="relative mx-auto h-[122px] w-[min(88vw,350px)] sm:h-[148px] sm:w-[500px]"
      >
        <div className="pointer-events-none absolute inset-0 opacity-45 blur-[42px]">
          {STUDIO_START_HERE_IDEAS.map((idea) => (
            <img
              key={`glow-${idea.src}`}
              src={idea.src}
              alt=""
              className={`absolute border-[6px] border-[#6b6b72]/75 object-cover shadow-[0_18px_52px_rgba(0,0,0,0.45)] ${idea.className}`}
            />
          ))}
        </div>

        {STUDIO_START_HERE_IDEAS.map((idea) => (
          <img key={idea.src} src={idea.src} alt="" draggable={false}
            className={cn('absolute border-[6px] border-white/85 object-cover brightness-[1.14] shadow-[0_24px_62px_rgba(0,0,0,0.58)]',idea.className)} />
        ))}
      </div>
      <h1 className="mt-7 text-[1.7rem] font-semibold leading-none tracking-[-0.035em] text-white sm:text-[2.15rem]">
        {t('title')}
      </h1>
      <p className="mx-auto mt-3 max-w-[390px] text-[13px] leading-6 text-white/35 sm:text-sm">
        {t('description')}
      </p>
    </div>
  );
}
