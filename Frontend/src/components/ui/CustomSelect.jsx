import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import "./CustomSelect.css";

export default function CustomSelect({
  value,
  options = [],
  onChange,
  placeholder = "Select...",
  icon: Icon,
  className = "",
  disabled = false,
  direction = "auto", // 'auto' | 'up' | 'down'
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState({});
  const [openUpState, setOpenUpState] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const dropdownRef = useRef(null);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);

  // Normalize options array safely
  const safeOptions = Array.isArray(options) ? options : [];
  const normalizedOptions = safeOptions.map((opt) =>
    typeof opt === "string" ? { value: opt, label: opt } : opt
  );

  const selectedOption = normalizedOptions.find(
    (opt) =>
      (value !== undefined && value !== null && String(opt.value).toLowerCase() === String(value).toLowerCase()) ||
      (opt.code && value !== undefined && value !== null && String(opt.code).toLowerCase() === String(value).toLowerCase()) ||
      (opt.name && value !== undefined && value !== null && String(opt.name).toLowerCase() === String(value).toLowerCase()) ||
      (opt.id && value !== undefined && value !== null && String(opt.id) === String(value))
  );

  const calculatePosition = () => {
    if (!dropdownRef.current) return { style: {}, openUp: false };
    const rect = dropdownRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;

    // Detect enclosing modal/dialog container (page-level <form>s shouldn't force upward flips when viewport has space)
    const container = dropdownRef.current.closest(
      ".modal-body, .modal-dialog, .modal-content, .admin-modal-box, .admin-qr-modal-box, .mentor-leave-modal-box, .ui-modal-box, .sa-modal-box, .ad-modal-box, dialog, [role='dialog']"
    );

    // Show up to 7 items on page-level dropdowns (5 inside modals), capped by available space
    const isMobile = viewportWidth <= 640;
    const itemHeight = isMobile ? 42 : 38;
    const verticalPadding = 12; // 6px top + 6px bottom
    const maxVisibleItems = container ? 5 : 7;
    const maxDropdownHeight = maxVisibleItems * itemHeight + verticalPadding;

    const itemCount = normalizedOptions.length;
    const naturalHeight = Math.max(48, itemCount * itemHeight + verticalPadding);
    const estimatedHeight = Math.min(maxDropdownHeight, naturalHeight);

    // Viewport-relative measurements
    const spaceBelowViewport = viewportHeight - rect.bottom;
    const spaceAboveViewport = rect.top;

    let spaceBelow = spaceBelowViewport;
    let spaceAbove = spaceAboveViewport;

    if (container) {
      const containerRect = container.getBoundingClientRect();
      const effectiveBottom = Math.min(viewportHeight, containerRect.bottom);
      const effectiveTop = Math.max(0, containerRect.top);
      spaceBelow = effectiveBottom - rect.bottom;
      spaceAbove = rect.top - effectiveTop;
    }

    let openUp = false;
    if (direction === "up") {
      openUp = spaceAbove >= 70 || spaceAboveViewport > spaceBelowViewport;
    } else if (direction === "down") {
      openUp = false;
    } else {
      // Smart Auto Positioning:
      // If near bottom of container / modal (last dropdown in form) or bottom of screen,
      // flip UPWARDS so it doesn't cover modal footer or overflow screen.
      if (spaceBelow < estimatedHeight + 12 && (spaceAbove >= estimatedHeight || spaceAbove > spaceBelow)) {
        openUp = true;
      } else if (spaceBelowViewport < estimatedHeight + 20 && spaceAboveViewport > spaceBelowViewport) {
        openUp = true;
      } else if (spaceBelow < 80 && spaceAbove > 80) {
        openUp = true;
      }
    }

    const availableSpace = openUp
      ? Math.min(spaceAbove, spaceAboveViewport) - 10
      : Math.min(spaceBelow, spaceBelowViewport) - 10;
    const maxHeight = Math.max(76, Math.min(maxDropdownHeight, availableSpace));
    
    const maxAllowedWidth = Math.max(120, viewportWidth - 16);
    const targetWidth = Math.min(rect.width > 0 ? rect.width : 160, maxAllowedWidth);
    const maxMenuWidth = Math.min(340, maxAllowedWidth);
    const alignRight = !container && rect.right > viewportWidth * 0.65;
    const computedLeft = Math.max(8, Math.min(rect.left, viewportWidth - targetWidth - 8));

    const computedStyle = {
      position: "fixed",
      width: container ? `${targetWidth}px` : "max-content",
      minWidth: `${targetWidth}px`,
      maxWidth: `${container ? targetWidth : maxMenuWidth}px`,
      maxHeight: `${maxHeight}px`,
      overflowY: "auto",
      zIndex: 2147483647,
    };

    if (alignRight) {
      computedStyle.right = `${Math.max(8, viewportWidth - rect.right)}px`;
      computedStyle.left = "auto";
    } else {
      computedStyle.left = `${computedLeft}px`;
      computedStyle.right = "auto";
    }

    if (openUp) {
      computedStyle.bottom = `${viewportHeight - rect.top + 6}px`;
      computedStyle.top = "auto";
    } else {
      computedStyle.top = `${rect.bottom + 6}px`;
      computedStyle.bottom = "auto";
    }

    return { style: computedStyle, openUp };
  };

  const updatePosition = () => {
    const { style, openUp } = calculatePosition();
    setOpenUpState(openUp);
    setMenuStyle(style);
  };

  useLayoutEffect(() => {
    if (isOpen) {
      updatePosition();
      const selectedIdx = normalizedOptions.findIndex((opt) =>
        selectedOption
          ? opt.value === selectedOption.value
          : value !== undefined && value !== null && String(opt.value).toLowerCase() === String(value).toLowerCase()
      );
      setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : normalizedOptions.length > 0 ? 0 : -1);
      if (menuRef.current) {
        const selectedEl = menuRef.current.querySelector(".custom-select-option--selected");
        if (selectedEl) {
          selectedEl.scrollIntoView({ block: "nearest" });
        }
      }
    } else {
      setHighlightedIndex(-1);
    }
  }, [isOpen, value, options]);

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0 || !menuRef.current) return;
    const optionEls = menuRef.current.querySelectorAll('[role="option"]');
    const targetEl = optionEls[highlightedIndex];
    if (targetEl) {
      targetEl.scrollIntoView({ block: "nearest" });
    }
  }, [isOpen, highlightedIndex]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e) => {
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target) &&
        menuRef.current && !menuRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside, { passive: true });
    document.addEventListener("focusin", handleClickOutside);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("focusin", handleClickOutside);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen]);

  const handleToggle = (e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (disabled) return;
    if (!isOpen) {
      const { style, openUp } = calculatePosition();
      setOpenUpState(openUp);
      setMenuStyle(style);
    }
    setIsOpen((prev) => !prev);
  };

  const handleSelect = (val) => {
    if (disabled) return;
    onChange(val);
    setIsOpen(false);
  };

  return (
    <div
      ref={dropdownRef}
      className={`custom-select-wrap ${isOpen ? "custom-select-wrap--open" : ""} ${
        disabled ? "custom-select-wrap--disabled" : ""
      } ${className}`}
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={selectedOption ? selectedOption.label : placeholder}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (isOpen) {
              e.preventDefault();
              setIsOpen(false);
            }
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!isOpen) {
              handleToggle();
            } else if (normalizedOptions.length > 0) {
              setHighlightedIndex((prev) => (prev + 1) % normalizedOptions.length);
            }
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (!isOpen) {
              handleToggle();
            } else if (normalizedOptions.length > 0) {
              setHighlightedIndex((prev) => (prev <= 0 ? normalizedOptions.length - 1 : prev - 1));
            }
          } else if (e.key === "Home" && isOpen && normalizedOptions.length > 0) {
            e.preventDefault();
            setHighlightedIndex(0);
          } else if (e.key === "End" && isOpen && normalizedOptions.length > 0) {
            e.preventDefault();
            setHighlightedIndex(normalizedOptions.length - 1);
          } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (!isOpen) {
              handleToggle();
            } else if (highlightedIndex >= 0 && highlightedIndex < normalizedOptions.length) {
              handleSelect(normalizedOptions[highlightedIndex].value);
              triggerRef.current?.focus();
            }
          }
        }}
        className="custom-select-trigger"
      >
        <div className="custom-select-left">
          {Icon && <Icon className="custom-select-icon" size={16} />}
          <span className="custom-select-label" title={selectedOption ? selectedOption.label : placeholder}>
            {selectedOption ? (
              selectedOption.label
            ) : (
              <span className="custom-select-placeholder">{placeholder}</span>
            )}
          </span>
        </div>
        <ChevronDown
          size={16}
          className={`custom-select-arrow ${isOpen ? "custom-select-arrow--rotate" : ""}`}
        />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={placeholder}
            className={`custom-select-dropdown ${openUpState ? "custom-select-dropdown--up" : ""}`}
            style={menuStyle}
          >
            {normalizedOptions.length === 0 ? (
              <div className="custom-select-empty" role="status">No options available</div>
            ) : (
              normalizedOptions.map((opt, idx) => {
                const isSelected = selectedOption ? opt.value === selectedOption.value : (value !== undefined && value !== null && String(opt.value).toLowerCase() === String(value).toLowerCase());
                const isHighlighted = idx === highlightedIndex;
                const OptIcon = opt.icon;
                return (
                  <div
                    key={opt.value}
                    role="option"
                    tabIndex={-1}
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => handleSelect(opt.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelect(opt.value);
                        triggerRef.current?.focus();
                      } else if (e.key === "Escape") {
                        setIsOpen(false);
                        triggerRef.current?.focus();
                      }
                    }}
                    className={`custom-select-option ${
                      isSelected ? "custom-select-option--selected" : ""
                    } ${isHighlighted ? "custom-select-option--highlighted" : ""}`}
                  >
                    <div className="custom-select-option-left">
                      {OptIcon && <OptIcon size={15} className="custom-select-opt-icon" />}
                      <span title={opt.label}>{opt.label}</span>
                    </div>
                    {isSelected && <Check size={15} className="custom-select-check" />}
                  </div>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
