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
  const dropdownRef = useRef(null);
  const menuRef = useRef(null);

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

    // Show exactly 3 items at once, then smooth scroll
    const isMobile = viewportWidth <= 640;
    const itemHeight = isMobile ? 42 : 38;
    const verticalPadding = 12; // 6px top + 6px bottom
    const maxVisibleItems = 3;
    const maxDropdownHeight = maxVisibleItems * itemHeight + verticalPadding; // 126px desktop, 138px mobile

    const itemCount = normalizedOptions.length;
    const naturalHeight = Math.max(48, itemCount * itemHeight + verticalPadding);
    const estimatedHeight = Math.min(maxDropdownHeight, naturalHeight);

    // Viewport-relative measurements
    const spaceBelowViewport = viewportHeight - rect.bottom;
    const spaceAboveViewport = rect.top;

    // Detect enclosing form or modal container (for first vs last entity detection)
    const container = dropdownRef.current.closest(
      ".modal-body, .modal-dialog, .modal-content, .admin-modal-box, .admin-qr-modal-box, .mentor-leave-modal-box, .ui-modal-box, .sa-modal-box, .ad-modal-box, dialog, [role='dialog'], form"
    );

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
    const computedLeft = Math.max(8, Math.min(rect.left, viewportWidth - targetWidth - 8));

    const computedStyle = {
      position: "fixed",
      left: `${computedLeft}px`,
      width: `${targetWidth}px`,
      minWidth: `${targetWidth}px`,
      maxHeight: `${maxHeight}px`,
      overflowY: "auto",
      zIndex: 2147483647,
    };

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
      if (menuRef.current) {
        const selectedEl = menuRef.current.querySelector(".custom-select-option--selected");
        if (selectedEl) {
          selectedEl.scrollIntoView({ block: "nearest" });
        }
      }
    }
  }, [isOpen, value, options]);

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
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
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
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={selectedOption ? selectedOption.label : placeholder}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setIsOpen(false);
          } else if ((e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") && !isOpen) {
            e.preventDefault();
            handleToggle();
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
              normalizedOptions.map((opt) => {
                const isSelected = selectedOption ? opt.value === selectedOption.value : (value !== undefined && value !== null && String(opt.value).toLowerCase() === String(value).toLowerCase());
                const OptIcon = opt.icon;
                return (
                  <div
                    key={opt.value}
                    role="option"
                    tabIndex={0}
                    aria-selected={isSelected}
                    onClick={() => handleSelect(opt.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelect(opt.value);
                      } else if (e.key === "Escape") {
                        setIsOpen(false);
                      }
                    }}
                    className={`custom-select-option ${
                      isSelected ? "custom-select-option--selected" : ""
                    }`}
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
