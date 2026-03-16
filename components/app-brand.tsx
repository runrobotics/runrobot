import Image from "next/image";
import Link from "next/link";

export function AppBrand({ subtitle }: { subtitle: string }) {
  return (
    <Link className="brand" href="/">
      <Image
        src="/runrobot_white_small.png"
        alt="RunRobot"
        width={42}
        height={42}
        className="brand-logo"
      />
      <span className="brand-copy">
        <span className="brand-title">RunRobot</span>
        <span className="brand-subtitle">{subtitle}</span>
      </span>
    </Link>
  );
}
