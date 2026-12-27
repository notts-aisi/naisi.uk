import {
  Heading as EmailHeading,
  Hr,
  Img,
  Link as EmailLink,
  Section,
  Text,
} from "@react-email/components";
import { cleanRichText, richTextProblem } from "@/lib/html/cleanRichText";
import { PART_TOO_LONG_TO_SHOW } from "@/lib/html/partTooLongWords";
import { videoEmbedFromUrl, type Block } from "@/lib/firestore/newsletterBlocks";

/**
 * Render a single block as email-safe React Email JSX. All styles are inline:
 * Gmail and Outlook strip <style> blocks.
 *
 * `staffPreview` is for the three preview routes alone, which only staff can
 * call: there, a rich text block too long to draw is drawn as one plain
 * paragraph saying so, so whoever previews sees a part is missing before
 * anything is sent. Off unless passed, so a real send draws nothing for such a
 * block, as the cleaner leaves it; `tests/rich-text-writers.test.mjs` holds that
 * nothing else passes it.
 */
export default function BlockRenderer({ block, staffPreview = false }: { block: Block; staffPreview?: boolean }) {
  switch (block.type) {
    case "heading":
      return <HeadingBlockView block={block} />;
    case "richText":
      return <RichTextBlockView block={block} staffPreview={staffPreview} />;
    case "image":
      return <ImageBlockView block={block} />;
    case "divider":
      return <Hr style={dividerStyle} />;
    case "video":
      return <VideoBlockView block={block} />;
  }
}

function VideoBlockView({ block }: { block: Extract<Block, { type: "video" }> }) {
  const embed = videoEmbedFromUrl(block.url);
  if (!embed) return null;
  // Email clients strip iframes, so a video block is a link in the inbox
  // whichever provider it came from. YouTube gets a clickable thumbnail on top
  // of that link; Loom publishes no thumbnail endpoint, so a Loom block is the
  // caption line and the link alone. Rendering a placeholder image instead
  // would put a broken picture in somebody's inbox to say nothing.
  const label = embed.provider === "loom" ? "Watch on Loom" : "Watch on YouTube";
  return (
    <Section style={sectionStyle}>
      {embed.thumbnailUrl && (
        <EmailLink href={embed.watchUrl} style={{ textDecoration: "none" }}>
          <Img
            src={embed.thumbnailUrl}
            alt={block.caption || label}
            width="100%"
            style={imageStyle}
          />
        </EmailLink>
      )}
      <Text style={captionStyle}>
        {block.caption ? `${block.caption} · ` : ""}
        <EmailLink href={embed.watchUrl} style={{ color: "#2563eb" }}>
          {label}
        </EmailLink>
      </Text>
    </Section>
  );
}

function HeadingBlockView({ block }: { block: Extract<Block, { type: "heading" }> }) {
  const style = block.level === 2 ? h2Style : h3Style;
  return (
    <Section style={sectionStyle}>
      <EmailHeading as={block.level === 2 ? "h2" : "h3"} style={style}>
        {block.text || "\u00A0"}
      </EmailHeading>
    </Section>
  );
}

function RichTextBlockView({
  block,
  staffPreview,
}: {
  block: Extract<Block, { type: "richText" }>;
  staffPreview: boolean;
}) {
  const clean = cleanRichText(block.html, "email");
  // Only a block the cleaner drew nothing for is asked why: one it drew
  // something for is inside every bound.
  if (staffPreview && clean === "" && richTextProblem(block.html, "email") !== null) {
    return (
      <Section style={sectionStyle}>
        <Text style={richTextStyle}>{PART_TOO_LONG_TO_SHOW}</Text>
      </Section>
    );
  }
  return (
    <Section style={sectionStyle}>
      <div
        // Only what `cleanRichText` keeps for an email reaches the inbox.
        dangerouslySetInnerHTML={{ __html: clean }}
        style={richTextStyle}
      />
    </Section>
  );
}

function ImageBlockView({ block }: { block: Extract<Block, { type: "image" }> }) {
  if (!block.url) return null;
  return (
    <Section style={sectionStyle}>
      <Img
        src={block.url}
        alt={block.alt}
        width="100%"
        style={imageStyle}
      />
      {block.caption && <Text style={captionStyle}>{block.caption}</Text>}
    </Section>
  );
}

// ---- inline styles (email-safe) ----

const sectionStyle: React.CSSProperties = {
  margin: "0 0 20px",
};

const h2Style: React.CSSProperties = {
  fontSize: "22px",
  fontWeight: 700,
  color: "#09090b",
  margin: "28px 0 12px",
  lineHeight: 1.25,
};

const h3Style: React.CSSProperties = {
  fontSize: "18px",
  fontWeight: 600,
  color: "#18181b",
  margin: "22px 0 10px",
  lineHeight: 1.3,
};

const richTextStyle: React.CSSProperties = {
  fontSize: "15px",
  lineHeight: 1.7,
  color: "#27272a",
};

const imageStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  maxWidth: "536px",
  height: "auto",
  borderRadius: "8px",
  border: "1px solid #e4e4e7",
};

const captionStyle: React.CSSProperties = {
  fontSize: "13px",
  color: "#71717a",
  fontStyle: "italic",
  margin: "8px 0 0",
  textAlign: "center",
};

const dividerStyle: React.CSSProperties = {
  borderColor: "#e4e4e7",
  margin: "32px 0",
};
