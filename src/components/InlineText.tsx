interface InlineTextProps {
  text: string;
  displayText?: string;
  fallback?: string;
  isEditing: boolean;
  onChange: (text: string) => void;
  onFinishEdit: () => void;
  singleLine?: boolean;
  style?: React.CSSProperties;
  textRef?: React.Ref<HTMLDivElement>;
  /** Extension point for rendering rich/partial inline formatting (e.g. bold runs) while keeping plain-text editing. */
  renderDisplayText?: (layoutText: string) => React.ReactNode;
}

export function InlineText({
  text,
  displayText,
  fallback,
  isEditing,
  onChange,
  onFinishEdit,
  singleLine,
  style,
  textRef,
  renderDisplayText,
}: InlineTextProps) {
  const visibleText = (isEditing ? text : displayText ?? text) || fallback || '';
  // A final newline occupies a line in a textarea. Keep that line in the layout too.
  const layoutText = !visibleText || visibleText.endsWith('\n')
    ? visibleText + '\u200B'
    : visibleText;

  return (
    <div className="relative min-w-0" style={{
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      ...style,
    }}>
      <div ref={textRef} style={{ visibility: isEditing ? 'hidden' : undefined }} aria-hidden={isEditing || undefined}>
        {renderDisplayText ? renderDisplayText(layoutText) : layoutText}
      </div>
      {isEditing && (
        <textarea
          autoFocus
          aria-label="Editar texto no canvas"
          value={text}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => onChange(singleLine ? event.target.value.replace(/\r?\n/g, ' ') : event.target.value)}
          onBlur={onFinishEdit}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (singleLine && event.key === 'Enter') event.preventDefault();
            if (event.key === 'Escape' || (singleLine && event.key === 'Enter')) onFinishEdit();
          }}
          className="absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent p-0 outline-none select-text"
          style={{
            font: 'inherit',
            lineHeight: 'inherit',
            letterSpacing: 'inherit',
            textAlign: 'inherit',
            textShadow: 'inherit',
            whiteSpace: 'inherit',
            overflowWrap: 'inherit',
            color: 'inherit',
          }}
        />
      )}
    </div>
  );
}
