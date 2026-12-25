import React, { useState } from "react";
import { X, ChevronLeft, ChevronRight, RotateCw, Layers } from "lucide-react";

export default function QuizFlashcardsModal({ title = "Quiz Flashcards", questions = [], onClose }) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const safeQuestions = Array.isArray(questions) ? questions : [];
  const current = safeQuestions[index];
  if (!current) return null;

  const correctOption =
    Array.isArray(current.options) && current.options[current.correct] != null
      ? current.options[current.correct]
      : "—";

  const goTo = (nextIdx) => {
    setFlipped(false);
    setIndex(nextIdx);
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000000,
        backgroundColor: "rgba(15, 23, 42, 0.72)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#ffffff",
          borderRadius: "18px",
          width: "min(620px, calc(100vw - 32px))",
          boxShadow: "0 25px 60px -12px rgba(15, 23, 42, 0.35)",
          border: "1px solid #e2e8f0",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 22px",
            borderBottom: "1px solid #e2e8f0",
            background: "linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "10px",
                background: "#4f46e5",
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Layers size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: "15.5px", fontWeight: 800, color: "#0f172a" }}>
                Flashcards — {title}
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                Card {index + 1} of {safeQuestions.length} • Click the card to flip
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#475569",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Card Body */}
        <div style={{ padding: "24px 22px" }}>
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            style={{
              width: "100%",
              minHeight: "220px",
              padding: "28px 24px",
              borderRadius: "16px",
              border: flipped ? "2px solid #86efac" : "2px solid #c7d2fe",
              background: flipped
                ? "linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)"
                : "linear-gradient(135deg, #f8fafc 0%, #eef2ff 100%)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "12px",
              cursor: "pointer",
              textAlign: "center",
              transition: "all 0.2s ease",
            }}
          >
            <span
              style={{
                fontSize: "11px",
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                padding: "4px 10px",
                borderRadius: "999px",
                background: flipped ? "#bbf7d0" : "#e0e7ff",
                color: flipped ? "#166534" : "#4338ca",
              }}
            >
              {flipped ? "Answer" : "Question"}
            </span>
            <div style={{ fontSize: flipped ? "18px" : "16.5px", fontWeight: 700, color: "#0f172a", lineHeight: 1.5 }}>
              {flipped ? correctOption : current.question}
            </div>
            {flipped && current.explanation && (
              <p style={{ margin: 0, fontSize: "13px", color: "#334155", maxWidth: "480px", lineHeight: 1.45 }}>
                {current.explanation}
              </p>
            )}
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "12px", color: "#64748b", marginTop: "6px" }}>
              <RotateCw size={13} /> Click to flip {flipped ? "back to question" : "to see answer"}
            </span>
          </button>

          {/* Progress Dots */}
          <div style={{ display: "flex", justifyContent: "center", gap: "6px", marginTop: "16px", flexWrap: "wrap" }}>
            {safeQuestions.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i)}
                style={{
                  width: i === index ? "20px" : "8px",
                  height: "8px",
                  borderRadius: "999px",
                  border: "none",
                  background: i === index ? "#4f46e5" : "#cbd5e1",
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                }}
              />
            ))}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "14px 22px",
            borderTop: "1px solid #e2e8f0",
            background: "#f8fafc",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <button
            type="button"
            disabled={index === 0}
            onClick={() => goTo(index - 1)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "8px 14px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: index === 0 ? "#94a3b8" : "#334155",
              fontSize: "13px",
              fontWeight: 700,
              cursor: index === 0 ? "not-allowed" : "pointer",
            }}
          >
            <ChevronLeft size={15} /> Previous
          </button>
          <button
            type="button"
            disabled={index >= safeQuestions.length - 1}
            onClick={() => goTo(index + 1)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "8px 14px",
              borderRadius: "10px",
              border: "none",
              background: index >= safeQuestions.length - 1 ? "#cbd5e1" : "#4f46e5",
              color: "#ffffff",
              fontSize: "13px",
              fontWeight: 700,
              cursor: index >= safeQuestions.length - 1 ? "not-allowed" : "pointer",
            }}
          >
            Next <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
