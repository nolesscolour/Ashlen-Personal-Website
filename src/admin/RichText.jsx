import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

// Body copy for a text block, typed straight onto the page in the site's own type styles.
// Free Tiptap core only (MIT). Allowed: paragraphs, bold, italic, links, bullet and numbered lists.
// Formatting buttons live in one shared toolbar (FormatBar) that acts on whichever body you're in.

const toHTML = (editor) => (editor.isEmpty ? "" : editor.getHTML());

export default function RichText({ value, onChange, onFocusEditor, placeholder = "Write here…" }) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onFocusRef = useRef(onFocusEditor);
  onFocusRef.current = onFocusEditor;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        code: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
        },
      }),
    ],
    content: value || "",
    editorProps: { attributes: { class: "proj-rich cms-prose", "data-placeholder": placeholder } },
    onUpdate: ({ editor }) => onChangeRef.current?.(toHTML(editor)),
    onFocus: ({ editor }) => onFocusRef.current?.(editor),
  });

  // keep in step when content changes from outside (undo, reload from file)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if ((value || "") !== toHTML(editor)) editor.commands.setContent(value || "", { emitUpdate: false });
  }, [value, editor]);

  return <EditorContent editor={editor} />;
}

// ---------- the one formatting toolbar, in the top bar ----------
export function FormatBar({ editor }) {
  const [, tick] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("");

  useEffect(() => {
    if (!editor) return;
    const on = () => tick((n) => n + 1);
    editor.on("transaction", on);
    editor.on("focus", on);
    editor.on("blur", on);
    return () => {
      editor.off("transaction", on);
      editor.off("focus", on);
      editor.off("blur", on);
    };
  }, [editor]);

  const live = editor && !editor.isDestroyed;
  const is = (n) => live && editor.isActive(n);
  const run = (fn) => () => live && fn(editor.chain().focus()).run();

  const Btn = ({ label, title, on, onClick, disabled }) => (
    <button
      type="button"
      className={`cms-tool${on ? " on" : ""}`}
      title={title}
      aria-label={title}
      aria-pressed={!!on}
      disabled={!live || disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {label}
    </button>
  );

  const openLink = () => {
    if (!live) return;
    setHref(editor.getAttributes("link").href || "");
    setLinkOpen(true);
  };
  const applyLink = (e) => {
    e.preventDefault();
    const v = href.trim();
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!v) chain.unsetLink().run();
    else chain.setLink({ href: /^(https?:|mailto:|\/|#)/i.test(v) ? v : `https://${v}` }).run();
    setLinkOpen(false);
  };

  return (
    <div className="cms-format" role="toolbar" aria-label="Text formatting" title={live ? "" : "Click into body text to format it"}>
      <Btn label={<b>B</b>} title="Bold (⌘B)" on={is("bold")} onClick={run((c) => c.toggleBold())} />
      <Btn label={<i>I</i>} title="Italic (⌘I)" on={is("italic")} onClick={run((c) => c.toggleItalic())} />
      <Btn label="Link" title="Link (select text first)" on={is("link")} onClick={openLink} />
      <span className="cms-tool-sep" />
      <Btn label="• List" title="Bullet list" on={is("bulletList")} onClick={run((c) => c.toggleBulletList())} />
      <Btn label="1. List" title="Numbered list" on={is("orderedList")} onClick={run((c) => c.toggleOrderedList())} />
      <span className="cms-tool-sep" />
      <Btn label="Clear" title="Clear formatting" onClick={run((c) => c.unsetAllMarks().clearNodes())} />
      {linkOpen ? (
        <form className="cms-linkbox" onSubmit={applyLink}>
          <input
            autoFocus
            value={href}
            onChange={(e) => setHref(e.target.value)}
            placeholder="https://…  (empty removes the link)"
            onKeyDown={(e) => e.key === "Escape" && setLinkOpen(false)}
          />
          <button type="submit" className="cms-btn sm">Apply</button>
          <button type="button" className="cms-btn sm ghost" onClick={() => setLinkOpen(false)}>Cancel</button>
        </form>
      ) : null}
    </div>
  );
}
