import GradientWaves from "../gradient-waves";
import styles from "../landing.module.css";

export default function OceanLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.ocean}>
      <div className={styles.scene} aria-hidden="true">
        <GradientWaves />
      </div>
      {children}
    </div>
  );
}
