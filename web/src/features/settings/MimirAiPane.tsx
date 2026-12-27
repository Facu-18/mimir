'use client';

import type { ReactNode } from 'react';
import { useAiInfo } from '@/lib/api';
import { type IconName, icons } from '@/shared/ui/icon/icons';
import { PopupButton } from '@/shared/ui/popup-button/PopupButton';
import { ProviderCard } from './controls/ProviderCard';
import { Toggle } from './controls/Toggle';
import styles from './MimirAiPane.module.css';
import { analyzeDelayOptions, type Option, type Settings } from './settings-model';

const NOT_AVAILABLE = 'Not available yet';

interface Provider {
  id: string;
  /** The `provider` that `GET /api/ai/info` reports when this one analyzes notes; none if it does not exist yet. */
  apiProvider: string | null;
  name: string;
  description: string;
  icon: IconName;
}

const providers: readonly Provider[] = [
  {
    id: 'claude-haiku',
    apiProvider: 'anthropic',
    name: 'Claude Haiku',
    description: 'Cloud · fast and accurate. Your note changes are sent to Anthropic.',
    icon: 'cloud26',
  },
  {
    id: 'qwen-local',
    apiProvider: 'lmstudio',
    name: 'Qwen · local',
    description: 'Runs in LM Studio on your own network. Your notes never reach the cloud.',
    icon: 'cpu26',
  },
];

/*
 * Locked rows: they show what the backend always does, so they offer exactly one choice.
 * Full reviews are post-MVP (README §11); the policy and edit rules live in
 * `backend/src/modules/ai/application/reconcile.ts`.
 */
const fullReviewOptions: readonly Option<string>[] = [{ value: 'none', label: NOT_AVAILABLE }];
const suggestionPolicyOptions: readonly Option<string>[] = [{ value: 'auto-with-safeguard', label: 'Apply, ask on my edits' }];
const ignore = () => undefined;

export interface MimirAiPaneProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}

/**
 * The "Mimir AI" preference pane (`61:1333`). Only the analysis delay is a choice; the model
 * comes from the API, and the other rows are locked to what the backend really does (S6).
 */
export function MimirAiPane({ settings, onChange }: MimirAiPaneProps) {
  const aiInfo = useAiInfo();
  const inUse = aiInfo.data?.provider;

  const statusOf = (provider: Provider) => {
    if (provider.apiProvider === null) return NOT_AVAILABLE;
    if (inUse === provider.apiProvider) return 'In use';
    if (aiInfo.isPending) return 'Checking…';
    return aiInfo.isError ? 'Not checked' : 'Not in use';
  };

  return (
    <div className={styles.pane}>
      <Group title="Model" titleId="settings-model">
        <div role="radiogroup" aria-labelledby="settings-model" className={styles.providers}>
          {providers.map((provider) => {
            const selected = provider.apiProvider !== null && inUse === provider.apiProvider;
            return (
              <div key={provider.id} data-provider={provider.id} className={styles.provider}>
                <ProviderCard
                  name={provider.name}
                  description={provider.description}
                  iconSrc={icons[provider.icon].src}
                  status={statusOf(provider)}
                  selected={selected}
                  disabled={provider.apiProvider === null}
                  focusable={provider.apiProvider !== null}
                />
              </div>
            );
          })}
        </div>
      </Group>

      <Group
        title="Analysis"
        titleId="settings-analysis"
        footnote="Mimir only sends what changed since the last analysis. If nothing changed, it doesn’t call the model."
      >
        <div className={styles.box}>
          <Row label="Analyze after I stop typing">
            <PopupButton
              label="Analyze after I stop typing"
              value={settings.analyzeDelaySeconds}
              options={analyzeDelayOptions}
              onChange={(analyzeDelaySeconds) => onChange({ analyzeDelaySeconds })}
            />
          </Row>
          <Row label="Full review of the note" hint="Catches missed tasks, duplicates and wrong dates">
            <PopupButton label="Full review of the note" value="none" options={fullReviewOptions} onChange={ignore} disabled />
          </Row>
          <Row label="When Mimir suggests changes" hint="This is how Mimir works today">
            <PopupButton
              label="When Mimir suggests changes"
              value="auto-with-safeguard"
              options={suggestionPolicyOptions}
              onChange={ignore}
              disabled
            />
          </Row>
        </div>
      </Group>

      <Group title="Your edits" titleId="settings-edits">
        <div className={styles.box}>
          <Row label="Never overwrite my manual edits" hint="Differences show up as suggestions">
            <Toggle label="Never overwrite my manual edits" checked onChange={ignore} disabled />
          </Row>
          <Row label="Keep the original phrase on dates" hint="For example “el jueves” → Thu, Nov 26">
            <Toggle label="Keep the original phrase on dates" checked onChange={ignore} disabled />
          </Row>
          <Row label="Delete tasks when I delete text">
            <Toggle label="Delete tasks when I delete text" checked={false} onChange={ignore} disabled />
          </Row>
        </div>
      </Group>
    </div>
  );
}

function Group({ title, titleId, footnote, children }: { title: string; titleId: string; footnote?: string; children: ReactNode }) {
  return (
    <section className={styles.group} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.groupTitle}>
        {title}
      </h3>
      {children}
      {footnote && <p className={styles.footnote}>{footnote}</p>}
    </section>
  );
}

/** A settings row (`Row/*`): label (and hint) on the left, the control on the right. */
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <div className={styles.label}>
        <span className={styles.labelText}>{label}</span>
        {hint && <span className={styles.hint}>{hint}</span>}
      </div>
      {children}
    </div>
  );
}
