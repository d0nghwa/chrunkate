import { Button } from '@/components/ui/button';
import { Icon } from './Icon';

export interface LandingScreenProps {
  readonly opening: boolean;
  readonly onOpenWorld: () => void;
}

export function LandingScreen({ opening, onOpenWorld }: LandingScreenProps) {
  return (
    <div className="pointer-events-auto absolute inset-0 flex flex-col items-center overflow-y-auto bg-canvas-backdrop px-6 pt-[clamp(48px,20vh,160px)] pb-12 [scrollbar-gutter:stable_both-edges]">
      <div className="flex w-full max-w-md shrink-0 flex-col items-center gap-4">
        <section
          aria-labelledby="landing-title"
          className="flex w-full flex-col items-center gap-4 rounded-xl border border-border-outer bg-surface-hud p-6 text-center shadow-hud"
        >
          <div className="flex flex-col items-center gap-2">
            <h1 id="landing-title" className="m-0 text-headline-lg text-fg">
              Chrunkate
            </h1>
            <p className="m-0 text-body-md text-fg-muted text-balance">
              Inspect your Minecraft: Java Edition world and delete stale chunks in your browser.
            </p>
          </div>

          <Button
            variant="primary"
            disabled={opening}
            onClick={onOpenWorld}
            className="h-auto w-full px-7 py-3.5 text-title-md"
          >
            <Icon name="folder_open" className="size-[22px]" />
            <span>{opening ? 'Opening…' : 'Open World Folder'}</span>
          </Button>

          <div className="w-full border-t border-border-outer pt-3">
            <p className="m-0 text-body-sm text-fg-muted text-pretty">
              Always backup your world. Chrunkate isn&apos;t responsible for lost data.
            </p>
          </div>
        </section>

        <section
          aria-label="Frequently asked questions"
          className="w-full divide-y divide-border-outer overflow-hidden rounded-xl border border-border-outer bg-surface-hud shadow-hud"
        >
          <FaqItem question="Does my world get uploaded anywhere?">
            No. Chrunkate is hosted and runs locally in your browser — your world files stay on your
            device and no data is ever sent anywhere.
          </FaqItem>

          <FaqItem question="Will this change my original world folder?">
            No. Your original files stay untouched. Exporting downloads a pruned .zip file that is a{' '}
            <strong className="font-semibold text-fg">copy</strong> of your original world.
          </FaqItem>

          <FaqItem question="Which Minecraft versions are supported?">
            This tool is experimental. Only Java Edition worlds containing 1.21.10 – 26.4 chunks
            have been tested. Bedrock Edition is not supported.
          </FaqItem>

          <FaqItem question="How should I prepare my world?">
            For the best results, back up your world first and optimize it to Minecraft 26.4 using
            the in-game Edit → Optimize World tool.
          </FaqItem>
        </section>
      </div>
    </div>
  );
}

interface FaqItemProps {
  readonly question: string;
  readonly children: React.ReactNode;
}

function FaqItem({ question, children }: FaqItemProps) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-3 px-4 py-3 text-left transition-colors motion-safe:duration-[var(--duration-state-change)] hover:bg-surface-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
        <span className="text-label-lg text-fg">{question}</span>
        <Icon
          name="expand_more"
          className="text-fg-muted transition-transform motion-safe:duration-[var(--duration-state-change)] group-open:rotate-180"
        />
      </summary>
      <div className="px-4 pb-3">
        <p className="m-0 text-body-sm text-fg-muted text-pretty">{children}</p>
      </div>
    </details>
  );
}
