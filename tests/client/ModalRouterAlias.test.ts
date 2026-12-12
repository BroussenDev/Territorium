import { afterEach, describe, expect, it, vi } from "vitest";
import { modalRouter } from "../../src/client/ModalRouter";

describe("ModalRouter aliases", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    history.replaceState(null, "", "/");
  });

  it("opens the target modal with the alias args, keeping the link's own", async () => {
    const tag = "alias-target-modal";
    const open = vi.fn();
    customElements.define(
      tag,
      class extends HTMLElement {
        open = open;
        close() {}
      },
    );
    document.body.appendChild(document.createElement(tag));
    modalRouter.register("alias-target", { tag });
    modalRouter.alias("old-name", "alias-target", { tab: "account" });

    history.replaceState(null, "", "/#modal=old-name&link=google");
    expect(modalRouter.routeFromHash()).toBe(true);
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open).toHaveBeenCalledWith({ tab: "account", link: "google" });
    // The URL now names the new route.
    const params = new URLSearchParams(window.location.hash.slice(1));
    expect(params.get("modal")).toBe("alias-target");
    expect(params.get("tab")).toBe("account");
  });
});
