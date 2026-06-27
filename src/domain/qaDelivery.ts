import type {
  ArtifactRef,
  DeliveryPackage,
  QualityReviewInput,
  QualityReviewResult
} from "./personnel.ts";

export function qualityReview(input: QualityReviewInput): QualityReviewResult {
  const issues = collectReviewIssues(input.acceptanceCriteria, input.artifactRefs);
  const riskLevel = issues.length === 0 ? "low" : issues.length <= 2 ? "medium" : "high";
  const acceptanceResult = issues.length === 0 ? "pass" : issues.length <= 2 ? "partial" : "fail";
  const deliveryRecommendation =
    acceptanceResult === "pass"
      ? "deliver"
      : acceptanceResult === "partial"
        ? "deliver_with_risks"
        : "hold";

  return {
    acceptanceResult,
    issues,
    riskLevel,
    deliveryRecommendation,
    artifactRefs: input.artifactRefs
  };
}

export function prepareDelivery(review: QualityReviewResult, summary: string): DeliveryPackage {
  return {
    deliverySummary: summary,
    artifactRefs: review.artifactRefs,
    riskLevel: review.riskLevel,
    openIssues: review.issues,
    recommendation: review.deliveryRecommendation
  };
}

function collectReviewIssues(criteria: string[], artifacts: ArtifactRef[]): string[] {
  const issues: string[] = [];

  if (criteria.length === 0) {
    issues.push("No acceptance criteria were provided.");
  }

  if (artifacts.length === 0) {
    issues.push("No delivery artifacts were provided.");
  }

  return issues;
}
