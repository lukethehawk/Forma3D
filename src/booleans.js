import { Evaluator } from 'three-bvh-csg';

export function createBooleanEvaluator() {
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  evaluator.attributes = ['position', 'normal'];
  evaluator.useCDTClipping = true;
  return evaluator;
}
