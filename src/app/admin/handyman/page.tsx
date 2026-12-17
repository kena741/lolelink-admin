'use client';
import React, { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import AdminPageHeader, { adminHeaderButtonClassName } from '@/components/AdminPageHeader';
import { getDisplayImageUrl } from '@/lib/media-url';
import { 
    Wrench, 
    RefreshCw, 
    Plus,
    Edit,
    Trash2,
    X,
    User,
    Mail,
    Phone,
    MapPin,
} from 'lucide-react';
import { StorageImage } from '@/components/StorageImage';
import { fetchHandymen, createHandyman, updateHandyman, deleteHandyman } from '@/features/handyman/handymanSlice';
import { fetchCategories } from '@/features/category/categorySlice';
import { fetchSubCategories } from '@/features/subcategory/subcategorySlice';
import { fetchProviders } from '@/features/provider/providerSlice';
import { SearchSelect, type SearchSelectOption } from '@/components/SearchSelect';
import { formatDisplayPhone } from '@/lib/phone-display';
import { useAdminPermissions } from '@/hooks/use-admin-permissions';
import { AdminListPagination } from '@/components/admin/AdminListPagination';
import { markAdminListFetched, shouldRefetchAdminList } from '@/lib/admin-list-cache';

const emptyForm = {
    providerId: '',
    firstName: '',
    lastName: '',
    email: '',
    phoneNumber: '',
    userName: '',
    userType: '',
    category: '',
    categoryId: '',
    subCategory: '',
    subCategoryId: '',
    address: '',
    countryCode: '',
    active: true,
    isActive: true,
};

const HandymanPage = () => {
    const dispatch = useAppDispatch();
    const { canWriteProviders } = useAdminPermissions();
    const { handymen, loading, error } = useAppSelector((state) => state.handyman);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingHandyman, setEditingHandyman] = useState<typeof handymen[0] | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const { providers, loading: providersLoading } = useAppSelector((state) => state.provider);
    const { categories, loading: categoriesLoading } = useAppSelector((state) => state.category);
    const { subCategories, loading: subCategoriesLoading } = useAppSelector(
        (state) => state.subcategory
    );
    const [formData, setFormData] = useState(emptyForm);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    // Load catalog + providers the first time the modal opens.
    useEffect(() => {
        if (!isModalOpen) return;
        if (categories.length === 0) void dispatch(fetchCategories());
        if (subCategories.length === 0) void dispatch(fetchSubCategories());
        if (providers.length === 0) void dispatch(fetchProviders());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isModalOpen, dispatch]);

    // Older handymen only stored category/subcategory names; resolve their ids once the catalog loads.
    useEffect(() => {
        if (!isModalOpen) return;
        setFormData((prev) => {
            let next = prev;
            if (!prev.categoryId && prev.category) {
                const match = categories.find((c) => c.categoryName === prev.category);
                if (match) next = { ...next, categoryId: match.id };
            }
            if (!prev.subCategoryId && prev.subCategory) {
                const match = subCategories.find(
                    (s) =>
                        s.subCategoryName === prev.subCategory &&
                        (!next.categoryId || s.categoryId === next.categoryId)
                );
                if (match) next = { ...next, subCategoryId: match.id };
            }
            return next;
        });
    }, [isModalOpen, categories, subCategories]);

    const providerOptions: SearchSelectOption[] = providers
        .filter((p) => Boolean(p.id) && !p.archived_at)
        .map((p) => {
            const name =
                [p.firstName ?? p.first_name, p.lastName ?? p.last_name].filter(Boolean).join(' ').trim() ||
                p.name ||
                'Provider';
            const phone = (p.phoneNumber ?? p.phone ?? '').trim();
            return {
                value: p.id,
                label: name,
                description: [phone, p.email].filter(Boolean).join(' · ') || undefined,
                searchText: [name, phone, phone.replace(/\D/g, ''), p.email, p.id]
                    .filter(Boolean)
                    .join(' '),
            };
        });

    const subCategoryOptions = subCategories.filter(
        (s) => !formData.categoryId || s.categoryId === formData.categoryId
    );

    useEffect(() => {
        if (!shouldRefetchAdminList('handymen', { hasRows: handymen.length > 0 })) return;
        void dispatch(fetchHandymen()).then((action) => {
            if (fetchHandymen.fulfilled.match(action)) markAdminListFetched('handymen');
        });
    }, [dispatch, handymen.length]);

    const totalPages = handymen.length > 0 ? Math.ceil(handymen.length / pageSize) : 1;
    const safePage = Math.min(currentPage, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const paginated = handymen.slice(startIdx, startIdx + pageSize);
    useEffect(() => {
        if (currentPage > totalPages) setCurrentPage(totalPages);
    }, [currentPage, totalPages]);
    useEffect(() => {
        setCurrentPage(1);
    }, [pageSize]);

    const handleOpenModal = (handyman?: typeof handymen[0]) => {
        if (handyman) {
            setEditingHandyman(handyman);
            setFormData({
                firstName: handyman.firstName || '',
                lastName: handyman.lastName || '',
                email: handyman.email || '',
                phoneNumber: handyman.phoneNumber || '',
                userName: handyman.userName || '',
                userType: handyman.userType || '',
                category: handyman.category || '',
                subCategory: handyman.subCategory || '',
                address: handyman.address || '',
                countryCode: handyman.countryCode || '',
                providerId: handyman.providerId || '',
                categoryId: handyman.categoryId || '',
                subCategoryId: handyman.subCategoryId || '',
                active: handyman.active ?? true,
                isActive: handyman.isActive ?? true,
            });
        } else {
            setEditingHandyman(null);
            setFormData(emptyForm);
        }
        setFormError(null);
        setIsModalOpen(true);
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setEditingHandyman(null);
        setFormData(emptyForm);
        setFormError(null);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        
        setFormError(null);
        if (!editingHandyman && !formData.providerId) {
            setFormError('Select the provider this handyman belongs to.');
            return;
        }

        // Empty strings are not valid ids/values for the API; send them as absent.
        const { providerId, categoryId, subCategoryId, ...rest } = formData;
        const payload = {
            ...rest,
            ...(providerId ? { providerId } : {}),
            ...(categoryId ? { categoryId } : {}),
            ...(subCategoryId ? { subCategoryId } : {}),
        };

        setSaving(true);
        try {
            if (editingHandyman) {
                await dispatch(updateHandyman({ id: editingHandyman.id, ...payload })).unwrap();
            } else {
                await dispatch(createHandyman(payload)).unwrap();
            }
            dispatch(fetchHandymen());
            handleCloseModal();
        } catch (err) {
            console.error('Failed to save handyman:', err);
            setFormError(
                typeof err === 'string'
                    ? err
                    : err instanceof Error
                      ? err.message
                      : 'Failed to save handyman'
            );
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Are you sure you want to delete this handyman?')) return;
        
        setDeletingId(id);
        try {
            await dispatch(deleteHandyman(id)).unwrap();
            dispatch(fetchHandymen());
        } catch (err) {
            console.error('Failed to delete handyman:', err);
        } finally {
            setDeletingId(null);
        }
    };

    const toggleActive = async (handyman: typeof handymen[0]) => {
        try {
            await dispatch(updateHandyman({
                id: handyman.id,
                active: !handyman.active,
                isActive: !handyman.isActive,
            })).unwrap();
            dispatch(fetchHandymen());
        } catch (err) {
            console.error('Failed to update handyman:', err);
        }
    };

    return (
        <>
            
                
                    <div className="mx-auto min-w-0 w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
                        <AdminPageHeader
                            title="Handyman"
                            breadcrumbs={[
                                { label: 'Dashboard', href: '/admin/dashboard' },
                                { label: 'Handyman' },
                            ]}
                            actions={
                                <>
                                    <button
                                        type="button"
                                        onClick={() => dispatch(fetchHandymen())}
                                        className={adminHeaderButtonClassName()}
                                    >
                                        <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                                        Refresh
                                    </button>
                                    {canWriteProviders && (
                                    <button
                                        type="button"
                                        onClick={() => handleOpenModal()}
                                        className={adminHeaderButtonClassName()}
                                    >
                                        <Plus className="h-4 w-4" />
                                        Add Handyman
                                    </button>
                                    )}
                                </>
                            }
                        />
                        {error && (
                            <div className="mb-6 rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-600">
                                {error}
                            </div>
                        )}

                        {loading && handymen.length === 0 ? (
                            <div className="text-center py-12">
                                <RefreshCw className="h-8 w-8 animate-spin text-indigo-600 mx-auto mb-4" />
                                <p className="text-gray-600">Loading handymen...</p>
                            </div>
                        ) : (
                            <div className="rounded-xl bg-white/80 backdrop-blur-xl border border-white/20 shadow-lg overflow-hidden">
                                {handymen.length === 0 ? (
                                    <div className="p-12 text-center">
                                        <Wrench className="h-16 w-16 text-gray-400 mx-auto mb-4" />
                                        <p className="text-lg font-semibold text-gray-900 mb-2">No handymen found</p>
                                        <p className="text-sm text-gray-600 mb-4">Get started by adding your first handyman</p>
                                        {canWriteProviders && (
                                        <button
                                            onClick={() => handleOpenModal()}
                                            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-accent"
                                        >
                                            <Plus className="h-4 w-4" />
                                            Add Handyman
                                        </button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto">
                                        <table className="w-full">
                                            <thead className="bg-gray-50/50 border-b border-gray-200">
                                                <tr>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                                        <input type="checkbox" className="rounded border-gray-300" />
                                                    </th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Name</th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Email</th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Phone</th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Username</th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">User Type</th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Category</th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Subcategory</th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Address</th>
                                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                                                    <th className="px-6 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-200/50">
                                                {paginated.map((handyman) => (
                                                    <tr 
                                                        key={handyman.id}
                                                        className="hover:bg-gray-50/50 transition-colors"
                                                    >
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <input type="checkbox" className="rounded border-gray-300" />
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <div className="flex items-center gap-2">
                                                                {getDisplayImageUrl(handyman.profileImage) ? (
                                                                    <StorageImage
                                                                        src={getDisplayImageUrl(handyman.profileImage)!}
                                                                        alt={`${handyman.firstName} ${handyman.lastName}`}
                                                                        width={32}
                                                                        height={32}
                                                                        loading="lazy"
                                                                        className="w-8 h-8 rounded-full object-cover"
                                                                    />
                                                                ) : (
                                                                    <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center">
                                                                        <User className="h-4 w-4 text-indigo-600" />
                                                                    </div>
                                                                )}
                                                                <span className="text-sm font-medium text-gray-900">
                                                                    {[handyman.firstName, handyman.lastName].filter(Boolean).join(' ') || 'N/A'}
                                                                </span>
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <div className="flex items-center gap-1 text-sm text-gray-600">
                                                                <Mail className="h-3 w-3" />
                                                                {handyman.email || 'N/A'}
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <div className="flex items-center gap-1 text-sm text-gray-600">
                                                                <Phone className="h-3 w-3" />
                                                                {formatDisplayPhone(handyman.phoneNumber) || 'N/A'}
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <span className="text-sm text-gray-900">{handyman.userName || 'N/A'}</span>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <span className="text-sm text-gray-600">{handyman.userType || 'N/A'}</span>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <span className="text-sm text-gray-600">{handyman.category || 'N/A'}</span>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            <span className="text-sm text-gray-600">{handyman.subCategory || 'N/A'}</span>
                                                        </td>
                                                        <td className="px-6 py-4">
                                                            <div className="flex items-center gap-1 text-sm text-gray-600 max-w-xs truncate">
                                                                <MapPin className="h-3 w-3 shrink-0" />
                                                                {handyman.address || 'N/A'}
                                                            </div>
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap">
                                                            {canWriteProviders ? (
                                                            <button
                                                                onClick={() => toggleActive(handyman)}
                                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-all ${
                                                                    handyman.active && handyman.isActive
                                                                        ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                                                }`}
                                                            >
                                                                {handyman.active && handyman.isActive ? 'Active' : 'Inactive'}
                                                            </button>
                                                            ) : (
                                                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                                                                handyman.active && handyman.isActive
                                                                    ? 'bg-emerald-100 text-emerald-700'
                                                                    : 'bg-gray-100 text-gray-700'
                                                            }`}>
                                                                {handyman.active && handyman.isActive ? 'Active' : 'Inactive'}
                                                            </span>
                                                            )}
                                                        </td>
                                                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                                            {canWriteProviders ? (
                                                            <div className="flex items-center justify-end gap-2">
                                                                <button
                                                                    onClick={() => handleOpenModal(handyman)}
                                                                    className="p-2 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                                                                    title="Edit"
                                                                >
                                                                    <Edit className="h-4 w-4" />
                                                                </button>
                                                                <button
                                                                    onClick={() => handleDelete(handyman.id)}
                                                                    disabled={deletingId === handyman.id}
                                                                    className="p-2 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                                                                    title="Delete"
                                                                >
                                                                    {deletingId === handyman.id ? (
                                                                        <RefreshCw className="h-4 w-4 animate-spin" />
                                                                    ) : (
                                                                        <Trash2 className="h-4 w-4" />
                                                                    )}
                                                                </button>
                                                            </div>
                                                            ) : null}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                                <AdminListPagination
                                    page={safePage}
                                    pageSize={pageSize}
                                    totalItems={handymen.length}
                                    totalPages={totalPages}
                                    onPageChange={setCurrentPage}
                                    onPageSizeChange={setPageSize}
                                />
                            </div>
                        )}
                    </div>

                    {/* Add/Edit Modal */}
                    {isModalOpen && (
                        <div 
                            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
                            onClick={handleCloseModal}
                        >
                            <div 
                                className="relative bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto"
                                onClick={(e) => e.stopPropagation()}
                            >
                                <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between z-10">
                                    <h2 className="text-xl font-bold text-gray-900">
                                        {editingHandyman ? 'Edit Handyman' : 'Add New Handyman'}
                                    </h2>
                                    <button
                                        onClick={handleCloseModal}
                                        className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                                    >
                                        <X className="h-5 w-5 text-gray-500" />
                                    </button>
                                </div>

                                <form onSubmit={handleSubmit} className="p-6">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        {!editingHandyman ? (
                                            <div className="md:col-span-2">
                                                <SearchSelect
                                                    id="handyman-provider"
                                                    label="Provider *"
                                                    value={formData.providerId}
                                                    onChange={(value) => setFormData({ ...formData, providerId: value })}
                                                    options={providerOptions}
                                                    placeholder="Search providers…"
                                                    searchPlaceholder="Search providers…"
                                                    emptyMessage="No matches"
                                                    loading={providersLoading}
                                                    loadingMessage="Loading providers…"
                                                />
                                            </div>
                                        ) : null}
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">First Name</label>
                                            <input
                                                type="text"
                                                value={formData.firstName}
                                                onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">Last Name</label>
                                            <input
                                                type="text"
                                                value={formData.lastName}
                                                onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                                            <input
                                                type="email"
                                                value={formData.email}
                                                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">Phone Number</label>
                                            <input
                                                type="text"
                                                value={formData.phoneNumber}
                                                onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">Country Code</label>
                                            <input
                                                type="text"
                                                value={formData.countryCode}
                                                onChange={(e) => setFormData({ ...formData, countryCode: e.target.value })}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                                placeholder="+251"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">Username</label>
                                            <input
                                                type="text"
                                                value={formData.userName}
                                                onChange={(e) => setFormData({ ...formData, userName: e.target.value })}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-2">User Type</label>
                                            <input
                                                type="text"
                                                value={formData.userType}
                                                onChange={(e) => setFormData({ ...formData, userType: e.target.value })}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                            />
                                        </div>
                                        <div>
                                            <label htmlFor="handyman-category" className="block text-sm font-medium text-gray-700 mb-2">Category</label>
                                            <select
                                                id="handyman-category"
                                                value={formData.categoryId}
                                                onChange={(e) => {
                                                    const picked = categories.find((c) => c.id === e.target.value);
                                                    setFormData({
                                                        ...formData,
                                                        categoryId: picked?.id ?? '',
                                                        category: picked?.categoryName ?? '',
                                                        subCategoryId: '',
                                                        subCategory: '',
                                                    });
                                                }}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                            >
                                                <option value="">
                                                    {categoriesLoading && categories.length === 0
                                                        ? 'Loading categories…'
                                                        : 'Select category'}
                                                </option>
                                                {categories.map((c) => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.categoryName}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label htmlFor="handyman-subcategory" className="block text-sm font-medium text-gray-700 mb-2">Subcategory</label>
                                            <select
                                                id="handyman-subcategory"
                                                value={formData.subCategoryId}
                                                disabled={!formData.categoryId}
                                                onChange={(e) => {
                                                    const picked = subCategories.find((s) => s.id === e.target.value);
                                                    setFormData({
                                                        ...formData,
                                                        subCategoryId: picked?.id ?? '',
                                                        subCategory: picked?.subCategoryName ?? '',
                                                    });
                                                }}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400"
                                            >
                                                <option value="">
                                                    {!formData.categoryId
                                                        ? 'Select a category first'
                                                        : subCategoriesLoading && subCategories.length === 0
                                                          ? 'Loading subcategories…'
                                                          : subCategoryOptions.length === 0
                                                            ? 'No subcategories'
                                                            : 'Select subcategory'}
                                                </option>
                                                {subCategoryOptions.map((s) => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.subCategoryName}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="md:col-span-2">
                                            <label className="block text-sm font-medium text-gray-700 mb-2">Address</label>
                                            <input
                                                type="text"
                                                value={formData.address}
                                                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                                                className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                            />
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <label className="flex items-center gap-2 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={formData.active}
                                                    onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                                                    className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
                                                />
                                                <span className="text-sm font-medium text-gray-700">Active</span>
                                            </label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <label className="flex items-center gap-2 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={formData.isActive}
                                                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                                                    className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
                                                />
                                                <span className="text-sm font-medium text-gray-700">Is Active</span>
                                            </label>
                                        </div>
                                    </div>

                                    {formError ? (
                                        <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                                            {formError}
                                        </div>
                                    ) : null}

                                    <div className="flex items-center gap-3 pt-6 border-t border-gray-200 mt-6">
                                        <button
                                            type="submit"
                                            disabled={saving}
                                            className="flex-1 rounded-lg bg-primary px-4 py-2.5 font-semibold text-primary-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
                                        >
                                            {saving
                                                ? 'Saving…'
                                                : editingHandyman
                                                  ? 'Update Handyman'
                                                  : 'Create Handyman'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleCloseModal}
                                            className="px-4 py-2.5 rounded-lg bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200 transition-colors"
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </div>
                    )}
                
            
        </>
    );
};

export default HandymanPage;

