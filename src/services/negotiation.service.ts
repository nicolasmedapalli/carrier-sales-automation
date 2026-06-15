export interface NegotiationInput {
  carrierOffer: number;
  maxRate: number;
  loadboardRate: number;
  round: number;
}

export interface NegotiationResult {
  decision: 'accept' | 'counter' | 'reject';
  agreed_rate?: number;
  counter_rate?: number;
  agent_message: string;
}

export function evaluateOffer(input: NegotiationInput): NegotiationResult {
  const { carrierOffer, maxRate, loadboardRate, round } = input;

  if (carrierOffer <= maxRate) {
    return {
      decision: 'accept',
      agreed_rate: carrierOffer,
      agent_message: `I can make that work at $${carrierOffer.toLocaleString()}.`,
    };
  }

  if (round >= 3) {
    return {
      decision: 'reject',
      agent_message:
        'I appreciate the counter, but I am not able to make that rate work on this load. Thanks for calling in, and please check back with us for future opportunities.',
    };
  }

  const stepFactor = round === 1 ? 0.4 : 0.7;
  const counterRate = Math.round(loadboardRate + (maxRate - loadboardRate) * stepFactor);

  return {
    decision: 'counter',
    counter_rate: counterRate,
    agent_message: `I cannot get to $${carrierOffer.toLocaleString()}, but I can offer $${counterRate.toLocaleString()} on this load.`,
  };
}
