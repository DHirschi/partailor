import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../components/Icon";
import { findArticle } from "./articles";

/** Opens the help at an article. */
export const OpenHelp = createContext<(id: string) => void>(() => {});

/** The small "?" beside a heading. Outside of any <summary>, so that it never folds a section. */
export function HelpLink({ id, about }: { id: string; about: string }) {
  const { t } = useTranslation();
  const open = useContext(OpenHelp);
  if (!findArticle(id)) return null;
  const label = t("help.about", { what: about });
  return (
    <button type="button" className="link help-link" onClick={() => open(id)} aria-label={label} title={label} data-testid={`help-link-${id}`}>
      <Icon name="help" size={16} />
    </button>
  );
}
