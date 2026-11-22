'use client';

import type { ReactNode } from 'react';
import { type IconName, icons } from '@/shared/ui/icon/icons';
import { PopupButton } from './controls/PopupButton';
import { ProviderCard } from './controls/ProviderCard';
import { Toggle } from './controls/Toggle';
import styles from './MimirAiPane.module.css';
import {
  analyzeDelayOptions,
  fullReviewOptions,
  type ModelId,
  type Settings,
  suggestionPolicyOptions,
} from './settings-model';

/**
 * Provider status. Nothing in the API reports whether Claude or Ollama is reachable, so the
 * screen never claims "Connected" (the design's sample state): it says it has not checked.
 */
const UNVERIFIED_STATUS = 'Not checked';

const providers: readonly { id: ModelId; name: string; description: string; icon: IconName }[] = [
  {
    id: 'claude-haiku',
    name: 'Claude Haiku',
    description: 'Cloud · fast and accurate. Your note changes are sent to Anthropic.',
    icon: 'cloud17',
  },
  {
    id: 'qwen-local',
    name: 'Qwen · local',
    description: 'Runs on this Mac through Ollama. Nothing leaves your computer.',
    icon: 'cpu17',
  },
];

export interface MimirAiPaneProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}

/** The "Mimir AI" preference pane (`61:1333`): model, analysis, and edit-safety settings. */
export function MimirAiPane({ settings, onChange }: MimirAiPaneProps) {
  const selectModelAt = (index: number) => {
    const provider = providers[(index + providers.length) % providers.length];
    if (!provider) return;
    onChange({ model: provider.id });
    // Keep keyboard focus on the newly checked card, as a native radio group does.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-provider="${provider.id}"] [role="radio"]`)?.focus());
  };

  return (
    <div className={styles.pane}>
      <Group title="Model" titleId="settings-model">
        <div role="radiogroup" aria-labelledby="settings-model" className={styles.providers}>
          {providers.map((provider, index) => (
            <div key={provider.id} data-provider={provider.id} className={styles.provider}>
              <ProviderCard
                name={provider.name}
                description={provider.description}
                iconSrc={icons[provider.icon].src}
                status={UNVERIFIED_STATUS}
                selected={settings.model === provider.id}
                onSelect={() => onChange({ model: provider.id })}
                onArrow={(direction) => selectModelAt(index + direction)}
              />
            </div>
          ))}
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
            <PopupButton
              label="Full review of the note"
              value={settings.fullReviewEvery}
              options={fullReviewOptions}
              onChange={(fullReviewEvery) => onChange({ fullReviewEvery })}
            />
          </Row>
          <Row label="When Mimir suggests changes">
            <PopupButton
              label="When Mimir suggests changes"
              value={settings.suggestionPolicy}
              options={suggestionPolicyOptions}
              onChange={(suggestionPolicy) => onChange({ suggestionPolicy })}
            />
          </Row>
        </div>
      </Group>

      <Group title="Your edits" titleId="settings-edits">
        <div className={styles.box}>
          <Row label="Never overwrite my manual edits" hint="Differences show up as suggestions">
            <Toggle
              label="Never overwrite my manual edits"
              checked={settings.neverOverwriteManualEdits}
              onChange={(neverOverwriteManualEdits) => onChange({ neverOverwriteManualEdits })}
            />
          </Row>
          <Row label="Keep the original phrase on dates" hint="For example “el jueves” → Thu, Nov 26">
            <Toggle
              label="Keep the original phrase on dates"
              checked={settings.keepOriginalDatePhrase}
              onChange={(keepOriginalDatePhrase) => onChange({ keepOriginalDatePhrase })}
            />
          </Row>
          <Row label="Delete tasks when I delete text">
            <Toggle
              label="Delete tasks when I delete text"
              checked={settings.deleteTasksWithText}
              onChange={(deleteTasksWithText) => onChange({ deleteTasksWithText })}
            />
          </Row>
        </div>
      </Group>
    </div>
  );
}

function Group({ title, titleId, footnote, children }: { title: string; titleId: string; footnote?: string; children: ReactNode }) {
  return (
    <section className={styles.group} aria-labelledby={titleId}>
      <h3 id={titleId} className="text-body-strong">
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
        <span className="text-body">{label}</span>
        {hint && <span className={styles.hint}>{hint}</span>}
      </div>
      {children}
    </div>
  );
}
