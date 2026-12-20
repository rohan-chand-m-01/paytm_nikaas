"""Paytm Nikaas hackathon contracts. Requires Pydantic 2."""

from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

Money = Annotated[Decimal, Field(ge=0, le=100_000_000, decimal_places=2)]
PositiveMoney = Annotated[Money, Field(gt=0)]
FxRate = Annotated[Decimal, Field(ge=1, le=1000)]
Purpose = Annotated[str, Field(pattern=r"^P\d{4}$")]
Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


class PpslCheckoutRequest(BaseModel):
    action: Literal["create"] = "create"
    caseId: UUID
    chaos: Literal["none", "partial", "swift", "partial-swift"]


class PpslPaymentRequest(BaseModel):
    action: Literal["pay"] = "pay"
    orderId: UUID
    installment: Literal[1, 2]


class PpslSettlement(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mock: Literal[True]
    event: Literal["TXN_SUCCESS"]
    orderId: UUID
    installment: Literal[1, 2]
    txnAmountUSD: PositiveMoney
    fxRateINR: FxRate
    settledAmountINR: Money
    swiftFeeDeductedUSD: Literal[0] | Annotated[int, Field(ge=15, le=35)]
    utrNumber: Annotated[str, Field(pattern=r"^MOCKPP\d{16}$")]


class CommercialInvoice(BaseModel):
    invoiceRef: Annotated[str, Field(min_length=1)]
    invoiceUsd: PositiveMoney


class EvidenceAnchor(BaseModel):
    documentId: UUID
    page: Annotated[int, Field(ge=1)]


class Reconciliation(BaseModel):
    rate: FxRate
    receivedUsd: PositiveMoney
    feeUsd: Money
    remittanceRef: Annotated[str, Field(min_length=1)]
    declaredPurpose: Purpose
    observedPurpose: Purpose
    shippingBill: Annotated[str, Field(pattern=r"^\d{7}$|^SELF_DECL_10L$")]
    anchor: EvidenceAnchor


class CheckerDecision(BaseModel):
    outcome: Literal["approve"]
    at: AwareDatetime


class SourceDocument(BaseModel):
    id: UUID
    kind: Literal["invoice", "shipping", "remittance", "other"]
    name: str
    sha256: Digest


class ExportClosurePack(BaseModel):
    version: Literal[1]
    case_id: UUID
    intake: CommercialInvoice
    review: Reconciliation
    checker_decision: CheckerDecision
    documents: Annotated[list[SourceDocument], Field(max_length=12)]


class AdBankAcknowledgement(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mock: Literal[True]
    event: Literal["EDPMS_ACK"]
    caseId: UUID
    packDigest: Digest
    irmNumber: Annotated[str, Field(pattern=r"^\d{16}$")]
    adBankCode: Literal["MOCK"]
    adBankIfsc: Literal["MOCK0000001"]
    purposeCode: Purpose
    realizedInr: Money
    edpmsStatus: Literal["CLOSED", "EXCEPTION_FLAGGED"]
    exceptionReasons: list[str]
