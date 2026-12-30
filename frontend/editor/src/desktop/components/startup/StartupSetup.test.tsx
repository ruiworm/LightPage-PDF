import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StartupSetup } from "@app/components/startup/StartupSetup";

const h = vi.hoisted(() => ({
  appVersion: undefined as string | undefined,
  setup: vi.fn(),
}));
vi.mock("@app/contexts/AppConfigContext", () => ({
  useAppConfig: () => ({ config: { appVersion: h.appVersion } }),
}));
vi.mock("@core/components/startup/StartupSetup", () => ({
  StartupSetup: (props: {
    children: ReactNode;
    refreshConfigOnMount: boolean;
  }) => {
    h.setup(props.refreshConfigOnMount);
    return <>{props.children}</>;
  },
}));
beforeEach(() => {
  h.appVersion = undefined;
  h.setup.mockClear();
});
afterEach(cleanup);

it("waits for desktop config readiness without fetching the bundled backend", () => {
  const view = render(<StartupSetup>Consent</StartupSetup>);
  expect(h.setup).not.toHaveBeenCalled();
  h.appVersion = "1.0";
  view.rerender(<StartupSetup>Consent</StartupSetup>);
  expect(h.setup).toHaveBeenCalledWith(false);
});
