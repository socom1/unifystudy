// @ts-nocheck
import React, { useState, useEffect, useRef } from "react";
import { motion, useDragControls } from "framer-motion";
import { db, auth } from "@/services/firebaseConfig";
import { ref, push, set, remove, update } from "@/services/offline/safeDatabase";
import { Palette, X } from "lucide-react";
import { useUndoableDelete } from "@/hooks/useUndoableDelete";
import { useFirebaseQuery } from "@/hooks/useFirebaseQuery";
import "./StickyWall.scss";

const colors = ["#2d3436", "#0984e3", "#6c5ce7", "#00b894", "#d63031", "#e17055"];

// Convert the keyed-object shape Firebase returns into the array shape
// the UI works with. Defined outside the component so its identity is
// stable and the hook doesn't re-run on every render.
const notesFromSnap = (raw) =>
  raw && typeof raw === "object"
    ? Object.entries(raw).map(([id, val]) => ({ id, ...val }))
    : [];

export default function StickyWall() {
  const [userId, setUserId] = useState(null);
  const containerRef = useRef(null);
  const softDelete = useUndoableDelete();

  // Auth Listener
  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) setUserId(user.uid);
      else setUserId(null);
    });
    return unsubscribe;
  }, []);

  // Notes: subscribe via the shared query hook. The hook handles the
  // useEffect lifecycle, snapshot conversion, and cleanup; we just
  // declare what we want to read.
  const { data: rawNotes } = useFirebaseQuery(
    userId ? `users/${userId}/sticky_notes` : null,
    { transform: notesFromSnap }
  );
  const notes = rawNotes ?? [];

  const addNote = () => {
    if (!userId) return;
    const notesRef = ref(db, `users/${userId}/sticky_notes`);
    const newNoteRef = push(notesRef);
    set(newNoteRef, {
      text: "",
      color: colors[Math.floor(Math.random() * colors.length)],
      x: 50 + Math.random() * 100, // Safe defaults
      y: 50 + Math.random() * 100,
      width: 240,
      height: 240,
      rotation: Math.random() * 4 - 2, 
    });
  };

  const updateNote = (id, updates) => {
    if (!userId) return;
    update(ref(db, `users/${userId}/sticky_notes/${id}`), updates);
  };

  const deleteNote = (id) => {
    if (!userId) return;
    softDelete({
      reference: ref(db, `users/${userId}/sticky_notes/${id}`),
      label: "Note deleted",
    });
  };

  return (
    <div className="sticky-wall">
        {/* Floating Toolbar */}
      <div className="floating-toolbar">
         <div className="toolbar-actions">
            <button onClick={addNote}>+ New Note</button>
         </div>
      </div>

      <div 
        className="wall-area" 
        ref={containerRef}
        onDoubleClick={(e) => {
            if (e.target === containerRef.current) {
                const rect = containerRef.current.getBoundingClientRect();
                const x = e.clientX - rect.left - 100;
                const y = e.clientY - rect.top - 100;
                
                if (!userId) return;
                const notesRef = ref(db, `users/${userId}/sticky_notes`);
                const newNoteRef = push(notesRef);
                set(newNoteRef, {
                  text: "",
                  color: colors[Math.floor(Math.random() * colors.length)],
                  x: Math.max(0, x),
                  y: Math.max(0, y),
                  width: 240,
                  height: 240,
                  rotation: Math.random() * 4 - 2, 
                });
            }
        }}
      >
        {notes.map((note) => (
          <StickyNote
            key={note.id}
            note={note}
            containerRef={containerRef}
            onUpdate={updateNote}
            onDelete={deleteNote}
          />
        ))}
         {notes.length === 0 && (
          <div className="empty-state">
            <p>Double-click anywhere to add a sticky note!</p>
          </div>
        )}
      </div>
    </div>
  );
}

function StickyNote({ note, containerRef, onUpdate, onDelete }) {
    const [isEditing, setIsEditing] = useState(false);
    const [showColorPicker, setShowColorPicker] = useState(false);
    const dragControls = useDragControls();
    // Tracks whether the most recent pointer interaction is actually a
    // drag, so a tap-without-drag can enter edit mode without a stray
    // tap during a drag accidentally triggering it.
    const draggingRef = useRef(false);

    // Local size state for immediate resizing feedback
    const [size, setSize] = useState({ 
        width: note.width || 240, 
        height: note.height || 240 
    });

    useEffect(() => {
        setSize({ width: note.width || 240, height: note.height || 240 });
    }, [note.width, note.height]);

    const renderText = (text) => {
        if (!text) return <span className="empty-note-hint">Double click to edit...</span>;
        
        // Simple link parsing
        const parts = text.split(/(\[\[.*?\]\])/g);
        return parts.map((part, index) => {
          if (part.startsWith('[[') && part.endsWith(']]')) {
            return (
              <span key={index} className="wiki-link">
                {part.slice(2, -2)}
              </span>
            );
          }
          return part;
        });
    };

    return (
        <motion.div
            className="sticky-note"
            drag
            dragListener={false} // Use header handle
            dragControls={dragControls}
            dragMomentum={false}
            dragElastic={0}
            // Key fix: Use simple initial/animate for position
            // Mechanical feel: Instant updates, no smoothing
            transition={{ duration: 0 }}
            initial={false}
            animate={{ 
                x: note.x || 0,
                y: note.y || 0,
                rotate: note.rotation || 0,
                zIndex: isEditing ? 50 : 10,
            }}
            style={{
                width: size.width,
                height: size.height,
                backgroundColor: note.color || colors[0],
                position: 'absolute',
                top: 0,
                left: 0,
            }}
            onDragStart={() => { draggingRef.current = true; }}
            onDragEnd={(e, info) => {
                const parentRect = containerRef.current?.getBoundingClientRect();
                if (!parentRect) return;

                const newX = (note.x || 0) + info.offset.x;
                const newY = (note.y || 0) + info.offset.y;

                // Clamp
                const clampedX = Math.max(0, Math.min(newX, parentRect.width - size.width));
                const clampedY = Math.max(0, Math.min(newY, parentRect.height - size.height));

                onUpdate(note.id, { x: clampedX, y: clampedY });
                // Defer reset so the synthetic click that follows a
                // pointer-up doesn't trip the "tap to edit" path.
                setTimeout(() => { draggingRef.current = false; }, 50);
            }}
            onClick={(e) => {
                // Mobile-friendly: a tap anywhere on the note (outside
                // the header, action buttons, and color palette — those
                // stop propagation themselves) enters edit mode.
                // Avoid firing during/after a drag, and skip if the user
                // is already editing.
                if (draggingRef.current || isEditing) {
                    setShowColorPicker(false);
                    return;
                }
                setShowColorPicker(false);
                setIsEditing(true);
            }}
        >
             {/* Drag Handle */}
            <div
                className="note-header"
                onPointerDown={(e) => dragControls.start(e)}
                style={{
                    height: '32px',
                    width: '100%',
                    cursor: 'grab',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    zIndex: 2,
                    borderBottom: '1px solid rgba(255,255,255,0.1)',
                    // Critical for mobile: without `touch-action: none` the
                    // browser captures the gesture for page panning and
                    // framer-motion's drag never engages.
                    touchAction: 'none',
                }}
            />

            {/* Actions */}
            <div className="note-actions">
                <button onClick={(e) => {
                    e.stopPropagation();
                    setShowColorPicker(!showColorPicker);
                }}>
                    <Palette size={14} />
                </button>
                <button onClick={(e) => {
                    e.stopPropagation();
                    onDelete(note.id);
                }}>
                    <X size={14} />
                </button>
            </div>

            {/* Color Picker */}
            {showColorPicker && (
                <div 
                    className="color-palette"
                    style={{
                        position: 'absolute',
                        top: '40px',
                        right: '5px',
                        padding: '8px',
                        background: 'rgba(0,0,0,0.85)',
                        borderRadius: '8px',
                        display: 'flex',
                        gap: '6px',
                        zIndex: 100,
                        backdropFilter: 'blur(4px)'
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                >
                    {colors.map(c => (
                        <div 
                            key={c}
                            onClick={(e) => {
                                e.stopPropagation();
                                onUpdate(note.id, { color: c });
                                setShowColorPicker(false);
                            }}
                            style={{
                                width: '20px',
                                height: '20px',
                                borderRadius: '50%',
                                background: c,
                                cursor: 'pointer',
                                border: note.color === c ? '2px solid white' : '1px solid rgba(255,255,255,0.3)',
                                transform: note.color === c ? 'scale(1.1)' : 'scale(1)'
                            }}
                        />
                    ))}
                </div>
            )}

            {/* Content */}
            <div className="note-content" style={{ marginTop: '30px', height: 'calc(100% - 30px)', overflow: 'hidden' }}>
                {isEditing ? (
                    <textarea
                        autoFocus
                        value={note.text}
                        placeholder="Write something..."
                        // Cap input length so a single note can't bloat
                        // the database or break the UI rendering loop.
                        maxLength={5000}
                        inputMode="text"
                        onChange={(e) => onUpdate(note.id, { text: e.target.value })}
                        onBlur={() => setIsEditing(false)}
                        onPointerDown={(e) => e.stopPropagation()} // Allow text selection
                        className="note-textarea"
                        style={{
                            background: 'transparent',
                            color: 'inherit',
                            width: '100%',
                            height: '100%',
                            resize: 'none',
                            border: 'none',
                            outline: 'none',
                            fontSize: 'inherit',
                            fontFamily: 'inherit',
                        }}
                    />
                ) : (
                    <div className="note-view" style={{ width: '100%', height: '100%', overflowY: 'auto', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
                        {renderText(note.text)}
                    </div>
                )}
            </div>

            {/* Resize Handle */}
            <div
                className="resize-handle"
                onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    // Capture the pointer so move/up events keep firing on
                    // this element even when the touch leaves the handle's
                    // bounds — without this, mobile resize stalls mid-drag.
                    const target = e.currentTarget as HTMLDivElement;
                    try { target.setPointerCapture(e.pointerId); } catch {}

                    const startX = e.clientX;
                    const startY = e.clientY;
                    const startW = size.width;
                    const startH = size.height;

                    const onMove = (moveEvent: PointerEvent) => {
                        const newW = Math.max(200, startW + (moveEvent.clientX - startX));
                        const newH = Math.max(200, startH + (moveEvent.clientY - startY));
                        setSize({ width: newW, height: newH });
                    };

                    const onUp = (upEvent: PointerEvent) => {
                        const newW = Math.max(200, startW + (upEvent.clientX - startX));
                        const newH = Math.max(200, startH + (upEvent.clientY - startY));
                        onUpdate(note.id, { width: newW, height: newH });

                        target.removeEventListener("pointermove", onMove);
                        target.removeEventListener("pointerup", onUp);
                        target.removeEventListener("pointercancel", onUp);
                        try { target.releasePointerCapture(e.pointerId); } catch {}
                    };

                    target.addEventListener("pointermove", onMove);
                    target.addEventListener("pointerup", onUp);
                    target.addEventListener("pointercancel", onUp);
                }}
            />
        </motion.div>
    );
}
