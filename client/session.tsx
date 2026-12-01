import { useState } from "react";
import { ArrowUpRight, ChevronDown, Clock3 } from "lucide-react";
import type { Question, Topic } from "../shared/types.ts";
import { budgets, planSession, type Minutes } from "../shared/session.ts";

export function SessionPlan({
  topics,
  onStudy,
}: {
  topics: Topic[];
  onStudy: (q: Question) => void;
}) {
  const [duration, setDuration] = useState<Minutes>(180);
  const { blocks, recall } = planSession(topics, duration);
  if (!blocks.length) return null;
  return (
    <details className="session-plan">
      <summary>
        <Clock3 size={19} />
        <strong>Plan a revision session</strong>
        <span>{duration} min</span>
        <ChevronDown size={16} />
      </summary>
      <div className="session-inner">
        <label>
          Time available{" "}
          <select value={duration} onChange={(e) => setDuration(Number(e.target.value) as Minutes)}>
            {budgets.map((n) => (
              <option key={n} value={n}>
                {n < 60 ? n + " minutes" : n / 60 + (n === 60 ? " hour" : " hours")}
              </option>
            ))}
          </select>
        </label>
        <p>
          Higher-ranked topics receive more study time. The last block is for recalling answers with
          your notes closed.
        </p>
        <ol>
          {blocks.map(({ topic, minutes }) => (
            <li key={topic.name}>
              <button className="text-link" onClick={() => onStudy(topic.questions[0])}>
                {topic.name}
                <ArrowUpRight size={13} />
              </button>
              <b>{minutes} min</b>
            </li>
          ))}
          <li>
            <span>Closed-book recall</span>
            <b>{recall} min</b>
          </li>
        </ol>
      </div>
    </details>
  );
}
