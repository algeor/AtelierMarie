import Image from "next/image";
import { BrandMark } from "@/components/rebrand";
import styles from "./Christmas.module.css";

export function ChristmasBrand({ eyebrow }: { eyebrow: string }) {
  return (
    <div className={styles.brand}>
      <BrandMark className={styles.signature} />
      <p className={styles.brandEyebrow}>{eyebrow}</p>
    </div>
  );
}

export function ChristmasWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`${styles.wordmark} ${compact ? styles.compactWordmark : ""} font-heading`}>
      <span className={styles.hatLetter}>
        A
        <Image src="/seasonal/christmas/fitted-santa-hat.png" alt="" aria-hidden="true" width={135} height={119} className={styles.hat} />
      </span>telier Marie
    </span>
  );
}
