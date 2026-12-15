import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";

// Body copy, typed straight onto the page in the site's own type styles. Free Tiptap core only (MIT).
// Select text: a small toolbar floats above it (bold, italic, link, lists, clear).
// Type "/" at the start of a line or after a space: a menu to add a block below or turn the line into a list.

const toHTML = (editor) => (editor.isEmpty ? "" : editor.getHTML());

const SLASH_ITEMS = [
  { id: "bullet", label: "Bullet list", hint: "Turn this line into a list", keys: "list bullet ul", kind: "list" },
  { id: "ordered", label: "Numbered list", hint: "1, 2, 3", keys: "list numbered ordered ol", kind: "list" },
  { id: "text", label: "Text block", hint: "New block below, with its own heading", keys: "text paragraph heading block", kind: "block" },
  { id: "image", label: "Image", hint: "Full-width image below", keys: "image picture photo", kind: "block" },
  { id: "pair", label: "Image pair", hint: "Two images side by side", keys: "pair two images side", kind: "block" },
  { id: "subcase", label: "Section", hint: "A titled section with its own blocks", keys: "section subcase group", kind: "block" },
];

export default function RichText({
  value,
  onChange,
  onFocusEditor,
  onSlashBlock, // (type) => void; adds a block after this one. Leave out to offer lists only.
  slashBlocks = ["text", "image", "pair", "subcase"],
  placeholder = "Write, or type / for more",
  paragraphsOnly = false,
  className = "proj-rich",
}) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onFocusRef = useRef(onFocusEditor);
  onFocusRef.current = onFocusEditor;
  const [slash, setSlash] = useState(null); // { from, to, query, x, y, index }
  const slashRef = useRef(null);
  slashRef.current = slash;

  const options = SLASH_ITEMS.filter((it) => (it.kind === "list" ? !paragraphsOnly : onSlashBlock && slashBlocks.includes(it.id)));
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const matches = (q) => optionsRef.current.filter((it) => !q || `${it.label} ${it.keys}`.toLowerCase().includes(q.toLowerCase()));

  const detectSlash = (ed) => {
    const { selection } = ed.state;
    if (!selection.empty || !ed.isFocused || !optionsRef.current.length) return setSlash(null);
    const $from = selection.$from;
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "￼");
    const m = before.match(/(?:^|\s)\/([a-z ]{0,20})$/i);
    if (!m) return setSlash(null);
    const from = $from.pos - m[1].length - 1;
    const c = ed.view.coordsAtPos($from.pos);
    setSlash((cur) => ({ from, to: $from.pos, query: m[1], x: c.left, y: c.bottom, index: cur?.from === from ? cur.index : 0 }));
  };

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
        ...(paragraphsOnly ? { bulletList: false, orderedList: false, listItem: false, listKeymap: false } : {}),
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
        },
      }),
    ],
    content: value || "",
    editorProps: {
      attributes: { class: `${className} cms-prose`, "data-placeholder": placeholder },
      handleKeyDown: (_view, e) => {
        const s = slashRef.current;
        if (!s) return false;
        const list = matches(s.query);
        if (!list.length) return false;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const d = e.key === "ArrowDown" ? 1 : -1;
          setSlash({ ...s, index: (Math.min(s.index, list.length - 1) + d + list.length) % list.length });
          return true;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          chooseRef.current(list[Math.min(s.index, list.length - 1)]);
          return true;
        }
        if (e.key === "Escape") {
          setSlash(null);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => {
      onChangeRef.current?.(toHTML(editor));
      detectSlash(editor);
    },
    onSelectionUpdate: ({ editor }) => detectSlash(editor),
    onFocus: ({ editor }) => onFocusRef.current?.(editor),
    onBlur: () => setTimeout(() => setSlash(null), 150),
  });

  const choose = (item) => {
    const s = slashRef.current;
    if (!editor || !s || !item) return;
    editor.chain().focus().deleteRange({ from: s.from, to: s.to }).run();
    setSlash(null);
    if (item.id === "bullet") return editor.chain().focus().toggleBulletList().run();
    if (item.id === "ordered") return editor.chain().focus().toggleOrderedList().run();
    // drop the now-empty line, then add the block after this one
    const { state } = editor;
    const $p = state.selection.$from;
    if ($p.depth === 1 && $p.parent.type.name === "paragraph" && $p.parent.content.size === 0 && state.doc.childCount > 1) {
      editor.view.dispatch(state.tr.delete($p.before(), $p.after()));
    }
    onSlashBlock?.(item.id);
  };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  // keep in step when content changes from outside (undo, reload from file)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if ((value || "") !== toHTML(editor)) editor.commands.setContent(value || "", { emitUpdate: false });
  }, [value, editor]);

  const list = slash ? matches(slash.query) : [];
  const active = slash ? Math.min(slash.index, list.length - 1) : -1;

  return (
    <>
      <EditorContent editor={editor} />
      {editor ? <FormatBubble editor={editor} lists={!paragraphsOnly} /> : null}
      {slash && list.length ? (
        <div
          className="cms-slash"
          role="listbox"
          aria-label="Insert"
          style={{
            left: Math.min(slash.x, window.innerWidth - 296),
            // open upward when there isn't room below the line
            ...(slash.y + 70 + list.length * 52 > window.innerHeight ? { bottom: window.innerHeight - slash.y + 30 } : { top: slash.y + 6 }),
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="cms-slash-k">{slash.query ? `“${slash.query}”` : "Insert"}</div>
          {list.map((it, i) => (
            <button
              key={it.id}
              type="button"
              role="option"
              aria-selected={i === active}
              className={i === active ? "on" : ""}
              onMouseEnter={() => setSlash({ ...slash, index: i })}
              onClick={() => choose(it)}
            >
              <span className="cms-slash-label">{it.label}</span>
              <span className="cms-slash-hint">{it.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

// ---------- the floating toolbar over selected text ----------
const BUBBLE_OPTIONS = { placement: "top", offset: 8 };

function FormatBubble({ editor, lists }) {
  const [linking, setLinkingState] = useState(false);
  const linkingRef = useRef(false);
  const setLinking = (v) => {
    linkingRef.current = v;
    setLinkingState(v);
  };
  // stable props: BubbleMenu re-registers itself whenever these change
  const shouldShow = useCallback(({ editor: ed, state, from, to }) => {
    if (!ed.isEditable) return false;
    if (linkingRef.current) return true;
    return ed.isFocused && from !== to && !state.selection.empty;
  }, []);
  const [href, setHref] = useState("");
  const [, tick] = useState(0);

  useEffect(() => {
    const on = () => tick((n) => n + 1);
    editor.on("transaction", on);
    return () => editor.off("transaction", on);
  }, [editor]);

  const c = () => editor.chain().focus();
  // a plain function, not a component, so the buttons aren't rebuilt on every keystroke
  const btn = (key, label, title, on, onClick) => (
    <button
      key={key}
      type="button"
      className={`cms-tool${on ? " on" : ""}`}
      title={title}
      aria-label={title}
      aria-pressed={!!on}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {label}
    </button>
  );

  const apply = (e) => {
    e.preventDefault();
    const v = href.trim();
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!v) chain.unsetLink().run();
    else chain.setLink({ href: /^(https?:|mailto:|\/|#)/i.test(v) ? v : `https://${v}` }).run();
    setLinking(false);
  };

  return (
    <BubbleMenu
      editor={editor}
      options={BUBBLE_OPTIONS}
      shouldShow={shouldShow}
      className="cms-bubble"
    >
      {linking ? (
        <form className="cms-bubble-link" onSubmit={apply}>
          <input
            autoFocus
            value={href}
            placeholder="https://…  (empty removes the link)"
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setLinking(false);
                editor.commands.focus();
              }
            }}
          />
          <button type="submit" className="cms-tool on">Apply</button>
        </form>
      ) : (
        <>
          {btn("b", <b>B</b>, "Bold (⌘B)", editor.isActive("bold"), () => c().toggleBold().run())}
          {btn("i", <i>I</i>, "Italic (⌘I)", editor.isActive("italic"), () => c().toggleItalic().run())}
          {btn("link", "Link", "Link", editor.isActive("link"), () => {
            setHref(editor.getAttributes("link").href || "");
            setLinking(true);
          })}
          {lists ? (
            <>
              <span className="cms-tool-sep" />
              {btn("ul", "•", "Bullet list", editor.isActive("bulletList"), () => c().toggleBulletList().run())}
              {btn("ol", "1.", "Numbered list", editor.isActive("orderedList"), () => c().toggleOrderedList().run())}
            </>
          ) : null}
          <span className="cms-tool-sep" />
          {btn("clear", "Clear", "Clear formatting", false, () => c().unsetAllMarks().run())}
        </>
      )}
    </BubbleMenu>
  );
}
