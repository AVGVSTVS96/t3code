import type { ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { LinkContextMenuItem, MarkdownLinkOccurrence } from "react-native-enriched-markdown";
import type { NativeMarkdownTextStyle } from "./SelectableMarkdownText.types";

const harness = vi.hoisted(() => ({
  platform: "ios" as "ios" | "android",
  lastProps: null as {
    readonly onLinksChange?: (links: MarkdownLinkOccurrence[]) => void;
    readonly linkContextMenuItems?: Record<string, LinkContextMenuItem[]>;
  } | null,
}));

type Children = { children?: ReactNode };

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return harness.platform;
    },
  },
  Share: { share: vi.fn() },
  StyleSheet: { hairlineWidth: 1 },
  View: ({ children }: Children) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock("react-native-enriched-markdown", () => ({
  EnrichedMarkdownText: (props: {
    onLinksChange?: (links: MarkdownLinkOccurrence[]) => void;
    linkContextMenuItems?: Record<string, LinkContextMenuItem[]>;
  }) => {
    harness.lastProps = props;
    return null;
  },
}));
vi.mock("../features/settings/appearance/AppearancePreferencesProvider", () => ({
  useAppearancePreferences: () => ({
    themeAppearance: "dark",
    mathRenderingEnabled: false,
  }),
}));
vi.mock("../components/ui/Menu", () => ({
  Menu: ({ children }: Children) => <div>{children}</div>,
}));
vi.mock("../components/ui/Dialog", () => ({
  alert: vi.fn(),
}));
vi.mock("./useEnrichedLinkVariants", () => ({
  useEnrichedLinkVariants: () => ({ linkVariants: undefined, linkPillContent: undefined }),
}));
vi.mock("./useRetryingImageSource", () => ({
  useRetryingImageSource: () => undefined,
}));
vi.mock("./HighlightedCodeBlock", () => ({
  HighlightedCodeBlock: () => null,
}));
vi.mock("./MermaidCodeBlock", () => ({
  MermaidCodeBlock: () => null,
}));
vi.mock("../lib/copyTextWithHaptic", () => ({
  copyTextWithHaptic: vi.fn(),
}));
vi.mock("../lib/composerContextClipboard", () => ({
  attachComposerContextClipboard: vi.fn(),
}));
vi.mock("./selectionCopyComposerContext", () => ({
  writeCopiedSelectionComposerContext: vi.fn(),
}));

import { MobileEnrichedMarkdownText } from "./EnrichedMarkdownText";
import { enrichedLinkVariantPattern } from "../lib/enrichedLinkPresentation";

const TEXT_STYLE: NativeMarkdownTextStyle = {
  color: "#fff",
  strongColor: "#fff",
  mutedColor: "#aaa",
  linkColor: "#4ea1ff",
  inlineCodeColor: "#fff",
  codeColor: "#fff",
  codeBackgroundColor: "#111",
  codeBlockBackgroundColor: "#111",
  fileTextColor: "#fff",
  quoteMarkerColor: "#666",
  dividerColor: "#333",
  fontSize: 15,
  lineHeight: 22,
  fontFamily: "System",
  headingFontFamily: "System",
  boldFontFamily: "System",
  monoFontFamily: "Menlo",
};

let root: Root | null = null;

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  harness.platform = "ios";
  harness.lastProps = null;
});

async function renderMarkdown(
  props: Omit<Parameters<typeof MobileEnrichedMarkdownText>[0], "textStyle">,
  links: ReadonlyArray<string>,
) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  root = createRoot(document.createElement("div"));
  await act(async () => {
    root!.render(<MobileEnrichedMarkdownText {...props} textStyle={TEXT_STYLE} />);
  });
  await act(async () => {
    harness.lastProps?.onLinksChange?.(links.map((url) => ({ url, label: url, title: "" })));
  });
  return harness.lastProps?.linkContextMenuItems;
}

describe("MobileEnrichedMarkdownText iOS linkContextMenuItems", () => {
  it("omits plain http(s) links so iOS keeps its native link menu", async () => {
    const compareUrl =
      "https://github.com/pingdotgg/t3code/compare/main...AVGVSTVS96:t3code:fix/example?expand=1";
    const items = await renderMarkdown(
      {
        markdown: `[Open draft](${compareUrl}) and [docs](http://example.com/docs)`,
        onLinkPress: () => {},
      },
      [compareUrl, "http://example.com/docs"],
    );

    expect(items).toBeUndefined();
  });

  it("keeps custom menus for web links that fileContextMenu claims, such as loopback or threads", async () => {
    const loopbackUrl = "http://localhost:5733";
    const compareUrl = "https://github.com/pingdotgg/t3code/compare/main...fork:branch";
    const items = await renderMarkdown(
      {
        markdown: `[Local](${loopbackUrl}) and [PR](${compareUrl})`,
        onLinkPress: () => {},
        fileContextMenu: (href) =>
          href === loopbackUrl
            ? {
                title: href,
                actions: [
                  { id: "open-on-device", title: "Open on this device" },
                  { id: "copy-link", title: "Copy link" },
                ],
              }
            : undefined,
      },
      [loopbackUrl, compareUrl],
    );

    expect(Object.keys(items ?? {})).toEqual([enrichedLinkVariantPattern(loopbackUrl)]);
    expect(items?.[enrichedLinkVariantPattern(loopbackUrl)]?.map((item) => item.text)).toEqual([
      "Open on this device",
      "Copy link",
    ]);
  });

  it("keeps the fallback menu for non-web links and embedded files", async () => {
    const relativeFile = "./README.md";
    const embeddedUrl = "https://example.com/diagram.png";
    const items = await renderMarkdown(
      {
        markdown: `[README](${relativeFile}) ![diagram](${embeddedUrl})`,
        onLinkPress: () => {},
        onImagePress: () => {},
        fileEmbedLabel: (href) => (href === embeddedUrl ? "diagram.png" : null),
      },
      [relativeFile, embeddedUrl],
    );

    expect(Object.keys(items ?? {}).sort()).toEqual(
      [enrichedLinkVariantPattern(relativeFile), enrichedLinkVariantPattern(embeddedUrl)].sort(),
    );
    expect(items?.[enrichedLinkVariantPattern(relativeFile)]?.map((item) => item.text)).toEqual([
      "Open link",
      "Copy link",
      "Share link",
    ]);
  });
});
