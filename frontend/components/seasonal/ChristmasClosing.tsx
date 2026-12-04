import Image from "next/image";
import { useTranslations } from "next-intl";
import styles from "./Christmas.module.css";

export function ChristmasClosing() {
  const t = useTranslations("christmas");
  return (
    <div className={styles.closing}>
      <Image src="/seasonal/christmas/closing-bow.svg" alt="" aria-hidden="true" width={76} height={96} />
      <p className={styles.closingLabel}>{t("closingLabel")}</p>
      <p className={`${styles.closingHeading} font-heading`}>{t("closing")}</p>
      <p>{t("closingBody")}</p>
    </div>
  );
}
