"use client";

import { useEffect, useRef } from "react";
import { basicSetup } from "codemirror";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import { python } from "@codemirror/lang-python";
import { javascript } from "@codemirror/lang-javascript";
import { oneDark } from "@codemirror/theme-one-dark";
import type { ArenaCodeLanguage } from "@/lib/arenaCode";

function languageExtension(language: ArenaCodeLanguage) {
  if (language === "cpp") return cpp();
  if (language === "python") return python();
  return javascript();
}

export default function ArenaCodeEditor({
  value,
  language,
  onChange,
  onSubmit,
  onRun,
  readOnly = false,
}: {
  value: string;
  language: ArenaCodeLanguage;
  onChange: (next: string) => void;
  onSubmit?: () => void;
  onRun?: () => void;
  readOnly?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const languageCompartment = useRef(new Compartment());
  const readOnlyCompartment = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmit);
  const onRunRef = useRef(onRun);
  onChangeRef.current = onChange;
  onSubmitRef.current = onSubmit;
  onRunRef.current = onRun;

  useEffect(() => {
    if (!hostRef.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        basicSetup,
        oneDark,
        languageCompartment.current.of(languageExtension(language)),
        readOnlyCompartment.current.of([
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ]),
        Prec.highest(
          keymap.of([
            {
              key: "Mod-Enter",
              preventDefault: true,
              run: () => {
                onSubmitRef.current?.();
                return true;
              },
            },
            {
              key: "Mod-Shift-Enter",
              preventDefault: true,
              run: () => {
                onRunRef.current?.();
                return true;
              },
            },
            indentWithTab,
          ])
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChangeRef.current(update.state.doc.toString());
        }),
        EditorView.contentAttributes.of({
          "aria-label": "Source code",
          spellcheck: "false",
          autocapitalize: "off",
          autocomplete: "off",
        }),
        EditorView.theme({
          "&": {
            height: "100%",
            fontSize: "12.5px",
            backgroundColor: "transparent",
          },
          ".cm-scroller": {
            fontFamily:
              "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
            lineHeight: "1.65",
            overflow: "auto",
          },
          ".cm-content": {
            minHeight: "340px",
            padding: "12px 0",
            caretColor: "var(--signal)",
          },
          ".cm-gutters": {
            backgroundColor: "rgba(0,0,0,0.18)",
            borderRight: "1px solid rgba(255,255,255,0.08)",
          },
          ".cm-focused": { outline: "none" },
        }),
      ],
    });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The editor is intentionally created once per mount; props sync through effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: languageCompartment.current.reconfigure(languageExtension(language)),
    });
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompartment.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
  }, [readOnly]);

  return (
    <div
      ref={hostRef}
      className="arena-code-editor h-[360px] overflow-hidden rounded-xl border border-line bg-[#282c34] sm:h-[440px]"
    />
  );
}
