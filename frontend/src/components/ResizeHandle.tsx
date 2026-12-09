import { useState, type PointerEvent as ReactPointerEvent } from 'react';

interface ResizeHandleProps {
  direction: 'vertical' | 'horizontal';
  onResizeDelta: (delta: number) => void;
  onReset?: () => void;
  title?: string;
}

/**
 * Draggable splitter handle for resizing sidebars (vertical) or stacked panes (horizontal).
 * Double-click resets to the default dimension when onReset is provided.
 */
export function ResizeHandle({
  direction,
  onResizeDelta,
  onReset,
  title = 'Drag to resize (double-click to reset)',
}: ResizeHandleProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    let lastPos = direction === 'vertical' ? event.clientX : event.clientY;
    setIsDragging(true);

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor =
      direction === 'vertical' ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const currentPos =
        direction === 'vertical' ? moveEvent.clientX : moveEvent.clientY;
      const delta = currentPos - lastPos;
      if (delta !== 0) {
        lastPos = currentPos;
        onResizeDelta(delta);
      }
    };

    const cleanup = () => {
      setIsDragging(false);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  if (direction === 'vertical') {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        title={title}
        onPointerDown={handlePointerDown}
        onDoubleClick={onReset}
        className={`group relative z-20 flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-border/80 transition-colors hover:bg-indigo-500/80 ${
          isDragging ? 'bg-indigo-500' : ''
        }`}
      >
        <div
          className={`h-8 w-0.5 rounded-full transition-colors ${
            isDragging
              ? 'bg-white'
              : 'bg-slate-600 group-hover:bg-indigo-200'
          }`}
        />
      </div>
    );
  }

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      title={title}
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      className={`group relative z-20 flex h-1.5 shrink-0 cursor-row-resize items-center justify-center bg-border/80 transition-colors hover:bg-indigo-500/80 ${
        isDragging ? 'bg-indigo-500' : ''
      }`}
    >
      <div
        className={`h-0.5 w-10 rounded-full transition-colors ${
          isDragging
            ? 'bg-white'
            : 'bg-slate-600 group-hover:bg-indigo-200'
        }`}
      />
    </div>
  );
}
