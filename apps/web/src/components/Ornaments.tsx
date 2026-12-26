type OrnamentProps = {
  className?: string;
  alt?: string;
};

export function ArchHeader({ className = "", alt = "" }: OrnamentProps) {
  return <img className={`ornament ornament-arch ${className}`.trim()} src="/ornaments/arch-header.png" alt={alt} />;
}

export function CrownArch({ className = "", alt = "" }: OrnamentProps) {
  return <img className={`ornament ornament-crown ${className}`.trim()} src="/ornaments/crown-arch.png" alt={alt} />;
}

export function HeartCrest({ className = "", alt = "" }: OrnamentProps) {
  return <img className={`ornament ornament-heart ${className}`.trim()} src="/ornaments/heart-crest.png" alt={alt} />;
}

export function DividerGem({ className = "", alt = "" }: OrnamentProps) {
  return <img className={`ornament ornament-divider ${className}`.trim()} src="/ornaments/divider-gem.png" alt={alt} />;
}

export function AvatarRing({ className = "", alt = "" }: OrnamentProps) {
  return <img className={`ornament ornament-avatar-ring ${className}`.trim()} src="/ornaments/avatar-ring.png" alt={alt} />;
}

export function CardCorner({ className = "", alt = "" }: OrnamentProps) {
  return <img className={`ornament ornament-card-corner ${className}`.trim()} src="/ornaments/card-corner.png" alt={alt} />;
}

export const BRAND_TAGLINE = "Work. Shop. Connect.";

export function RoyalShowpiece({ subtitle = BRAND_TAGLINE }: { subtitle?: string }) {
  return (
    <div className="royal-showpiece">
      <div className="royal-showpiece-crown">
        <CrownArch className="royal-showpiece-arch" />
        <div className="royal-showpiece-copy">
          <p className="royal-wordmark">BUNNY</p>
          <p className="royal-wordmark-sub">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}
