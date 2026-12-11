import { memo } from "react";
import { Square, Volume2 } from "lucide";
import { Button } from "../ui/button";
import { MorphIcon } from "~/components/MorphIcon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  isReadAloudSupported,
  markdownToSpeechChunks,
  speakMessage,
  stopSpeaking,
  useIsSpeakingMessage,
} from "./readAloud";

export const MessageReadAloudButton = memo(function MessageReadAloudButton({
  threadKey,
  messageId,
  text,
}: {
  threadKey: string;
  messageId: string;
  text: string;
}) {
  const speaking = useIsSpeakingMessage(threadKey, messageId);
  if (!isReadAloudSupported()) return null;

  const label = speaking ? "Stop reading" : "Read aloud";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            onClick={() =>
              speaking
                ? stopSpeaking()
                : speakMessage(threadKey, messageId, markdownToSpeechChunks(text))
            }
            type="button"
            size="xs"
            variant="ghost-muted"
          />
        }
      >
        <MorphIcon className="size-3" icon={speaking ? Square : Volume2} />
      </TooltipTrigger>
      <TooltipPopup>
        <p>{label}</p>
      </TooltipPopup>
    </Tooltip>
  );
});
