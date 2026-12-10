import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Info,
  Lock,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { auctionService } from '../services/auctionService';
import type {
  AuctionCondition,
  AuctionImage,
  AuctionWithDetails,
  Category,
  SuggestedPriceResult,
} from '../types/database';
import { CONDITION_LABELS, formatCurrency, toLocalDateTimeInputValue } from '../utils/formatters';
import { validateAuctionForm, validateImageFile } from '../utils/validation';

interface StagedImage {
  file: File;
  previewUrl: string;
}

export function CreateAuction() {
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [categories, setCategories] = useState<Category[]>([]);
  const [existingAuction, setExistingAuction] = useState<AuctionWithDetails | null>(null);
  const [existingImages, setExistingImages] = useState<AuctionImage[]>([]);
  const [removedImages, setRemovedImages] = useState<AuctionImage[]>([]);
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [condition, setCondition] = useState<AuctionCondition>('like_new');
  const [startingPrice, setStartingPrice] = useState('');
  const [minimumIncrement, setMinimumIncrement] = useState('10');
  const [startTime, setStartTime] = useState(() => toLocalDateTimeInputValue(new Date()));
  const [endTime, setEndTime] = useState(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000))
  );

  const [loadingInitial, setLoadingInitial] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<SuggestedPriceResult | null>(null);
  const [loadingSuggestion, setLoadingSuggestion] = useState(false);

  const isPriceAndTimeLocked = Boolean(
    existingAuction && (existingAuction.status === 'active' || existingAuction.bid_count > 0)
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingInitial(true);
      try {
        const cats = await auctionService.getCategories();
        if (!active) return;
        setCategories(cats);
        if (!isEditMode && cats.length > 0) {
          setCategoryId(cats[0].id);
        }

        if (isEditMode && id) {
          const auc = await auctionService.getAuctionById(id);
          if (!active) return;
          if (!auc) {
            setSubmitError('Auction listing not found.');
            return;
          }
          if (user && auc.seller_id !== user.id) {
            setSubmitError('You are not authorized to edit another seller’s listing.');
            return;
          }
          setExistingAuction(auc);
          setExistingImages(auc.images ?? []);
          setTitle(auc.title);
          setDescription(auc.description);
          setCategoryId(auc.category_id);
          setCondition(auc.condition);
          setStartingPrice(String(auc.starting_price));
          setMinimumIncrement(String(auc.minimum_increment));
          setStartTime(toLocalDateTimeInputValue(new Date(auc.start_time)));
          setEndTime(toLocalDateTimeInputValue(new Date(auc.end_time)));
        }
      } catch (err) {
        if (active) {
          setSubmitError(err instanceof Error ? err.message : 'Unable to load listing editor.');
        }
      } finally {
        if (active) setLoadingInitial(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [id, isEditMode, user]);

  useEffect(() => {
    return () => {
      stagedImages.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
  }, [stagedImages]);

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const totalCount = existingImages.length + stagedImages.length + files.length;
    if (totalCount > 6) {
      showToast({
        title: 'Image Limit Exceeded',
        description: 'You can attach up to 6 product images per auction.',
        variant: 'warning',
      });
      return;
    }

    const validStaged: StagedImage[] = [];
    for (const file of files) {
      const err = validateImageFile(file);
      if (err) {
        showToast({ title: 'Invalid Image', description: err, variant: 'error' });
        continue;
      }
      validStaged.push({
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    setStagedImages((prev) => [...prev, ...validStaged]);
    e.target.value = '';
  };

  const handleFetchAiPrice = async () => {
    if (!categoryId) return;
    setLoadingSuggestion(true);
    try {
      const result = await auctionService.getSuggestedStartingPrice(categoryId, condition);
      setAiSuggestion(result);
    } catch (err) {
      showToast({
        title: 'Estimator Unavailable',
        description: err instanceof Error ? err.message : 'Could not calculate price suggestion.',
        variant: 'error',
      });
    } finally {
      setLoadingSuggestion(false);
    }
  };

  const applyAiSuggestion = () => {
    if (!aiSuggestion || isPriceAndTimeLocked) return;
    setStartingPrice(String(aiSuggestion.suggested_starting_price));
    setMinimumIncrement(String(aiSuggestion.suggested_increment));
    showToast({
      title: 'Suggested Pricing Applied',
      description: `Starting price set to ${formatCurrency(aiSuggestion.suggested_starting_price)}.`,
      variant: 'info',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitError(null);

    const errors = validateAuctionForm(
      {
        title,
        description,
        category_id: categoryId,
        condition,
        starting_price: startingPrice,
        minimum_increment: minimumIncrement,
        start_time: startTime,
        end_time: endTime,
      },
      { requireFutureEnd: !isEditMode, isPriceLocked: isPriceAndTimeLocked }
    );

    if (existingImages.length + stagedImages.length === 0) {
      errors.images = 'Upload at least 1 clear product image.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      if (isEditMode && id && existingAuction) {
        if (existingAuction.status === 'ended' || existingAuction.status === 'cancelled') {
          throw new Error('Completed or cancelled auctions cannot be modified.');
        }

        await auctionService.updateAuction(
          id,
          user.id,
          {
            title,
            description,
            category_id: categoryId,
            condition,
            ...(isPriceAndTimeLocked
              ? {}
              : {
                  starting_price: Number(startingPrice),
                  minimum_increment: Number(minimumIncrement),
                  start_time: new Date(startTime).toISOString(),
                  end_time: new Date(endTime).toISOString(),
                }),
          },
          stagedImages.map((s) => s.file),
          removedImages
        );

        showToast({
          title: 'Listing Updated',
          description: 'Your changes have been saved.',
          variant: 'success',
        });
        navigate('/dashboard/seller');
      } else {
        await auctionService.createAuction(
          user.id,
          {
            title,
            description,
            category_id: categoryId,
            condition,
            starting_price: Number(startingPrice),
            minimum_increment: Number(minimumIncrement),
            start_time: new Date(startTime).toISOString(),
            end_time: new Date(endTime).toISOString(),
          },
          stagedImages.map((s) => s.file)
        );

        showToast({
          title: 'Listing Submitted for Admin Approval',
          description: 'Once verified by an administrator, your auction will go live on BidBattle.',
          variant: 'success',
        });
        navigate('/dashboard/seller');
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save auction listing.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingInitial) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <LoadingSpinner label="Preparing auction form..." />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <Link
          to="/dashboard/seller"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-blue)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Seller Dashboard
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold">
          {isEditMode ? 'Edit Auction Listing' : 'Sell a Product on BidBattle'}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          All new listings undergo administrator verification before appearing in public search.
        </p>
      </div>

      {isPriceAndTimeLocked && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-[var(--status-warning-bg)] p-4 text-sm text-[var(--status-warning)]">
          <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">Price & Duration Locked</p>
            <p className="mt-0.5 text-xs">
              This auction is active or already has bids. To protect bidders against manipulation, starting price, increment, and schedule cannot be altered.
            </p>
          </div>
        </div>
      )}

      {submitError && (
        <div role="alert" className="mb-6 flex items-center gap-2 rounded-2xl border border-red-500/30 bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]">
          <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          {submitError}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-8"
      >
        <div>
          <label htmlFor="auc-title" className="mb-1.5 block text-sm font-semibold">
            Product Title <span aria-hidden="true">*</span>
          </label>
          <input
            id="auc-title"
            type="text"
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Leica M6 Classic 35mm Rangefinder Camera"
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
          />
          {fieldErrors.title && <p className="mt-1 text-xs text-[var(--status-danger)]">{fieldErrors.title}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="auc-cat" className="mb-1.5 block text-sm font-semibold">
              Category <span aria-hidden="true">*</span>
            </label>
            <select
              id="auc-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
            >
              <option value="">Select category...</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            {fieldErrors.category_id && (
              <p className="mt-1 text-xs text-[var(--status-danger)]">{fieldErrors.category_id}</p>
            )}
          </div>

          <div>
            <label htmlFor="auc-condition" className="mb-1.5 block text-sm font-semibold">
              Product Condition <span aria-hidden="true">*</span>
            </label>
            <select
              id="auc-condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value as AuctionCondition)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
            >
              {Object.entries(CONDITION_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="auc-desc" className="mb-1.5 block text-sm font-semibold">
            Detailed Description <span aria-hidden="true">*</span>
          </label>
          <textarea
            id="auc-desc"
            rows={5}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe condition, accessories included, provenance, serial checks, and shipping/pickup notes..."
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
          />
          {fieldErrors.description && (
            <p className="mt-1 text-xs text-[var(--status-danger)]">{fieldErrors.description}</p>
          )}
        </div>

        {/* AI-Powered Starting Price Recommendation */}
        {!isPriceAndTimeLocked && categoryId && (
          <div className="rounded-2xl border border-blue-500/25 bg-blue-500/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <Sparkles className="h-4 w-4 text-[var(--brand-blue)]" aria-hidden="true" />
                  AI-Assisted Starting Price Estimator
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Analyzes comparable Supabase listings in this category and condition to suggest a competitive reserve-free opening bid.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleFetchAiPrice()}
                disabled={loadingSuggestion}
                className="rounded-xl border border-[var(--brand-blue)]/40 bg-[var(--surface-card)] px-4 py-2 text-xs font-bold text-[var(--brand-blue)] transition hover:bg-[var(--brand-blue)] hover:text-white disabled:opacity-60"
              >
                {loadingSuggestion ? 'Analyzing...' : 'Suggest Starting Price'}
              </button>
            </div>

            {aiSuggestion && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3.5 text-sm">
                <div className="space-y-0.5">
                  <p className="font-bold">
                    Recommended Start: {formatCurrency(aiSuggestion.suggested_starting_price)}{' '}
                    <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">
                      (Min Increment: {formatCurrency(aiSuggestion.suggested_increment)})
                    </span>
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Confidence: <strong className="uppercase">{aiSuggestion.confidence}</strong> ·{' '}
                    {aiSuggestion.sample_count} comparable listings analyzed
                  </p>
                </div>
                <button
                  type="button"
                  onClick={applyAiSuggestion}
                  className="rounded-xl bg-[var(--brand-blue)] px-3.5 py-2 text-xs font-bold text-white"
                >
                  Apply Suggestion
                </button>
              </div>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="auc-start-price" className="mb-1.5 block text-sm font-semibold">
              Starting Price (USD) <span aria-hidden="true">*</span>
            </label>
            <input
              id="auc-start-price"
              type="number"
              min="1"
              step="0.01"
              required
              disabled={isPriceAndTimeLocked}
              value={startingPrice}
              onChange={(e) => setStartingPrice(e.target.value)}
              placeholder="150.00"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
            />
            {fieldErrors.starting_price && (
              <p className="mt-1 text-xs text-[var(--status-danger)]">{fieldErrors.starting_price}</p>
            )}
          </div>

          <div>
            <label htmlFor="auc-inc" className="mb-1.5 block text-sm font-semibold">
              Minimum Bid Increment (USD) <span aria-hidden="true">*</span>
            </label>
            <input
              id="auc-inc"
              type="number"
              min="1"
              step="0.01"
              required
              disabled={isPriceAndTimeLocked}
              value={minimumIncrement}
              onChange={(e) => setMinimumIncrement(e.target.value)}
              placeholder="10.00"
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
            />
            {fieldErrors.minimum_increment && (
              <p className="mt-1 text-xs text-[var(--status-danger)]">{fieldErrors.minimum_increment}</p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="auc-start-time" className="mb-1.5 block text-sm font-semibold">
              Auction Start Date & Time <span aria-hidden="true">*</span>
            </label>
            <input
              id="auc-start-time"
              type="datetime-local"
              required
              disabled={isPriceAndTimeLocked}
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
            />
            {fieldErrors.start_time && (
              <p className="mt-1 text-xs text-[var(--status-danger)]">{fieldErrors.start_time}</p>
            )}
          </div>

          <div>
            <label htmlFor="auc-end-time" className="mb-1.5 block text-sm font-semibold">
              Auction End Date & Time <span aria-hidden="true">*</span>
            </label>
            <input
              id="auc-end-time"
              type="datetime-local"
              required
              disabled={isPriceAndTimeLocked}
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
            />
            {fieldErrors.end_time && (
              <p className="mt-1 text-xs text-[var(--status-danger)]">{fieldErrors.end_time}</p>
            )}
          </div>
        </div>

        {/* Multi-Image Upload */}
        <div>
          <label htmlFor="auc-images" className="mb-1.5 block text-sm font-semibold">
            Product Images <span aria-hidden="true">*</span>{' '}
            <span className="text-xs font-normal text-[var(--text-secondary)]">
              (Up to 6 images · JPG, PNG, WebP, GIF · max 5 MB each)
            </span>
          </label>

          <label
            htmlFor="auc-images"
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--surface-inset)] px-6 py-8 text-center transition hover:border-[var(--brand-blue)]"
          >
            <Upload className="h-8 w-8 text-[var(--brand-blue)]" aria-hidden="true" />
            <span className="mt-2 text-sm font-bold text-[var(--text-primary)]">
              Click to select product photos
            </span>
            <span className="mt-1 text-xs text-[var(--text-secondary)]">
              Uploaded securely to Supabase Storage under your verified user path
            </span>
            <input
              id="auc-images"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleFilesSelected}
              className="visually-hidden"
            />
          </label>

          {fieldErrors.images && (
            <p className="mt-1.5 text-xs text-[var(--status-danger)]">{fieldErrors.images}</p>
          )}

          {(existingImages.length > 0 || stagedImages.length > 0) && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {existingImages.map((img) => (
                <div key={img.id} className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-subtle)]">
                  <img src={img.image_url} alt="Existing listing" className="h-full w-full object-cover" />
                  {!isPriceAndTimeLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setExistingImages((prev) => prev.filter((i) => i.id !== img.id));
                        setRemovedImages((prev) => [...prev, img]);
                      }}
                      aria-label="Remove existing image"
                      className="absolute right-2 top-2 rounded-lg bg-red-600 p-1.5 text-white shadow-sm hover:bg-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}

              {stagedImages.map((item, index) => (
                <div key={item.previewUrl} className="group relative aspect-square overflow-hidden rounded-xl border border-blue-500/40">
                  <img src={item.previewUrl} alt={`Selected product ${index + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(item.previewUrl);
                      setStagedImages((prev) => prev.filter((_, idx) => idx !== index));
                    }}
                    aria-label="Remove selected image"
                    className="absolute right-2 top-2 rounded-lg bg-slate-900/80 p-1.5 text-white hover:bg-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--surface-elevated)] p-3.5 text-xs text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-blue)]" aria-hidden="true" />
          <span>
            Remember: As the seller, you cannot place bids on your own listing. Anti-sniping protection automatically extends the deadline by 2 minutes if a valid bid arrives in the final 2 minutes.
          </span>
        </div>

        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <Link
            to="/dashboard/seller"
            className="rounded-xl border border-[var(--border-strong)] px-5 py-3 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[var(--brand-blue)] px-7 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--brand-blue-hover)] disabled:opacity-60"
          >
            {submitting
              ? isEditMode
                ? 'Saving Changes...'
                : 'Submitting Listing...'
              : isEditMode
                ? 'Save Listing Updates'
                : 'Submit for Admin Approval'}
          </button>
        </div>
      </form>
    </div>
  );
}
