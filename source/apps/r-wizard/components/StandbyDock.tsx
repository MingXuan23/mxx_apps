import { STANDBY_SIZE, getItemDef } from '../registries';
import type { GridItemInstance, GridSlotRef } from '../types';
import { ItemTileFace } from './ActiveGridPanel';

export interface StandbyDockProps {
  standbyGrid: (GridItemInstance | null)[];
  selectedSlot: GridSlotRef | null;
  draggingSlot?: GridSlotRef | null;
  hoverSlot?: GridSlotRef | null;
  readOnly?: boolean;
  onSlotClick: (index: number) => void;
  onSlotPointerDown?: (ref: GridSlotRef, e: React.PointerEvent) => void;
}

export function StandbyDock({
  standbyGrid,
  selectedSlot,
  draggingSlot,
  hoverSlot,
  readOnly = false,
  onSlotClick,
  onSlotPointerDown,
}: StandbyDockProps) {
  return (
    <div
      aria-label="Standby 10-slot dock"
      className="flex shrink-0 items-center gap-1.5 bg-[#fdf6e3] px-2.5 py-1.5"
    >
      <div className="flex w-11 shrink-0 flex-col leading-none">
        <span className="text-[8px] font-black tracking-wider text-[#3b2f2f] uppercase">
          Bench
        </span>
        <span className="mt-0.5 text-[7px] font-bold text-[#9a3412]">10 Slots</span>
      </div>

      <div className="grid min-w-0 flex-1 grid-cols-5 gap-1">
        {Array.from({ length: STANDBY_SIZE }, (_, idx) => {
          const instance = standbyGrid[idx] ?? null;
          const isSelected = selectedSlot?.zone === 'standby' && selectedSlot.index === idx;
          const isDragging = draggingSlot?.zone === 'standby' && draggingSlot.index === idx;
          const isHovered = hoverSlot?.zone === 'standby' && hoverSlot.index === idx;
          const itemDef = instance ? getItemDef(instance.itemId) : null;

          return (
            <button
              key={idx}
              type="button"
              data-drop-zone="standby"
              data-drop-index={idx}
              data-standby-index={idx}
              aria-label={
                itemDef ? `Standby ${idx + 1}: ${itemDef.name}` : `Empty standby ${idx + 1}`
              }
              onPointerDown={(e) => {
                if (!readOnly && instance && onSlotPointerDown) {
                  onSlotPointerDown({ zone: 'standby', index: idx }, e);
                }
              }}
              onClick={() => onSlotClick(idx)}
              className={`relative flex h-11 w-full touch-none items-center justify-center rounded-lg transition focus:outline-none ${
                isDragging
                  ? 'opacity-30 scale-95'
                  : isHovered
                    ? 'z-20 ring-2 ring-[#16a34a] bg-[#dcfce7]'
                    : isSelected
                      ? 'z-10 ring-2 ring-[#f59e0b] ring-offset-1 ring-offset-[#fdf6e3]'
                      : ''
              } ${
                !instance
                  ? 'border border-dashed border-[#b09a7a] bg-[#f5e6c8] hover:border-[#0284c7]'
                  : ''
              }`}
            >
              {instance ? (
                <ItemTileFace instance={instance} compact />
              ) : (
                <span className="text-[9px] font-bold text-[#8a7254]">{idx + 1}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
