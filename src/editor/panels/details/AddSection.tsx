"use client";

import React, { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/editor/components/Button";
import { Icon } from "@/editor/components/Icon";
import { Menu, MenuItem, MenuSeparator } from "@/editor/components/Menu";
import { afterDraw } from "@/editor/shell/afterDraw";
import { useSectionUse } from "./sectionUse";

/** The "Add" at the end of a panel (Front door track, FD4): the sections this layer does not use yet, by name. */
export const AddSection: React.FC<{ layerId: string | null; waiting: ReadonlyArray<{ id: string; title: string }> }> = ({ layerId, waiting }) => {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { every, setEvery, ask } = useSectionUse();
  if (!every && waiting.length === 0) return null;
  const choose = (id: string) => {
    if (layerId) ask(layerId, id);
    setOpen(false);
    afterDraw(() => button.current?.closest("aside")?.querySelector(`[data-section-id="${id}"]`)?.scrollIntoView({ block: "center" }));
  };
  return (
    <div className="ll:px-4 ll:py-3 ll:border-t ll:border-border">
      <Button ref={button} size="sm" className="ll:w-full" aria-haspopup="menu" aria-expanded={open} data-testid="add-section" leftIcon={<Icon icon={Plus} size={12} />} onClick={() => (open ? setOpen(false) : afterDraw(() => setOpen(true)))} /* a menu closes when its panel scrolls: let the scroll that brought the button here end first */>
        Add more
      </Button>
      <Menu open={open} onClose={() => setOpen(false)} anchorRef={button} aria-label="Add more to this layer">
        {waiting.map((s) => <MenuItem key={s.id} onClick={() => choose(s.id)}>{s.title}</MenuItem>)}
        {waiting.length > 0 && <MenuSeparator />}
        <MenuItem role="menuitemcheckbox" checked={every} onClick={() => { setEvery(!every); setOpen(false); }}>Always show everything</MenuItem>
      </Menu>
    </div>
  );
};
