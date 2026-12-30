import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOOGLE_IDENTITY_SCRIPT_SRC } from './google-identity';
import { GoogleSignInButton } from './GoogleSignInButton';

const scripts = () => document.querySelectorAll(`script[src="${GOOGLE_IDENTITY_SCRIPT_SRC}"]`);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Google Identity Services loader', () => {
  it('injects the GIS script only once across two mounts, then renders the button when it loads', async () => {
    const onCredential = vi.fn();
    const first = render(<GoogleSignInButton clientId="client-1" onCredential={onCredential} />);
    first.unmount();
    render(<GoogleSignInButton clientId="client-1" onCredential={onCredential} />);

    expect(scripts()).toHaveLength(1);
    const script = scripts()[0] as HTMLScriptElement;
    expect(script.async).toBe(true);

    const initialize = vi.fn();
    const renderButton = vi.fn();
    vi.stubGlobal('google', { accounts: { id: { initialize, renderButton } } });
    await act(async () => {
      script.dispatchEvent(new Event('load'));
    });

    expect(initialize).toHaveBeenCalledTimes(1);
    expect(renderButton).toHaveBeenCalledTimes(1);
    expect(scripts()).toHaveLength(1);
  });
});
