import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

// Body copy editor for text blocks. Free Tiptap core only (MIT).
// Allowed: paragraphs, bold, italic, links, bullet and numbered lists.
// Headings stay as their own block fields so the page hierarchy can't drift.

const toHTML = (editor) => (editor.isEmpty ? "" : editor.getHTML());

function LinkBox({ editor, onClose }) {
  const [href, setHref] = useState(editor.getAttributes("link").href || "");
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);
  const apply = (e) => {
    e.preventDefault();
    const v = href.trim();
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!v) chain.unsetLink().run();
    else chain.setLink({ href: /^(https?:|mailto:|\/|#)/i.test(v) ? v : `https://${v}` }).run();
    onClose();
  };
  return (
    <form className="cms-linkbox" onSubmit={apply}>
      <input
        ref={ref}
        value={href}
        onChange={(e) => setHref(e.target.value)}
        placeholder="https://…  (empty removes the link)"
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      />
      <button type="submit" className="cms-btn sm">Apply</button>
      <button type="button" className="cms-btn sm ghost" onClick={onClose}>Cancel</button>
    </form>
  );
}

export default function RichText({ value, onChange, placeholder = "Write here…" }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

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
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { class: "cms-prose", "data-placeholder": placeholder } },
    onUpdate: ({ editor }) => onChangeRef.current?.(toHTML(editor)),
  });

  // keep the editor in step when content changes from outside (undo, reload from file)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if ((value || "") !== toHTML(editor)) editor.commands.setContent(value || "", { emitUpdate: false });
  }, [value, editor]);

  if (!editor) return null;

  const Btn = ({ on, run, label, title, disabled }) => (
    <button
      type="button"
      className={`cms-tool${on ? " on" : ""}`}
      title={title}
      aria-label={title}
      aria-pressed={!!on}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      {label}
    </button>
  );
  const c = () => editor.chain().focus();

  return (
    <div className="cms-rich">
      <div className="cms-toolbar" role="toolbar" aria-label="Text formatting">
        <Btn label={<b>B</b>} title="Bold (⌘B)" on={editor.isActive("bold")} run={() => c().toggleBold().run()} />
        <Btn label={<i>I</i>} title="Italic (⌘I)" on={editor.isActive("italic")} run={() => c().toggleItalic().run()} />
        <Btn label="Link" title="Link (select text first)" on={editor.isActive("link")} run={() => setLinkOpen((v) => !v)} />
        <span className="cms-tool-sep" />
        <Btn label="• List" title="Bullet list" on={editor.isActive("bulletList")} run={() => c().toggleBulletList().run()} />
        <Btn label="1. List" title="Numbered list" on={editor.isActive("orderedList")} run={() => c().toggleOrderedList().run()} />
        <span className="cms-tool-sep" />
        <Btn label="Clear" title="Clear formatting" run={() => c().unsetAllMarks().clearNodes().run()} />
        <span className="cms-tool-sep" />
        <Btn label="↶" title="Undo text (⌘Z)" disabled={!editor.can().undo()} run={() => c().undo().run()} />
        <Btn label="↷" title="Redo text (⇧⌘Z)" disabled={!editor.can().redo()} run={() => c().redo().run()} />
      </div>
      {linkOpen && <LinkBox editor={editor} onClose={() => setLinkOpen(false)} />}
      <EditorContent editor={editor} />
    </div>
  );
}
