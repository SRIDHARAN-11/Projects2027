import { useState } from 'react';
import { useAdmin } from '@/hooks/useAdmin';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { formatFirebaseError } from '@/lib/errorFormatter';
import { User, UserRole } from '@/types';
import {
    ArrowLeft,
    Users,
    Search,
    Loader2,
    Mail,
    Building,
    Edit2,
    Check,
    X
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Label } from '@/components/ui/label';

const roles: { value: UserRole; label: string; color: string }[] = [
    { value: 'student', label: 'Student', color: 'bg-secondary text-secondary-foreground' },
    { value: 'teacher', label: 'Advisor', color: 'bg-warning/10 text-warning border-warning/20' },
    { value: 'hod', label: 'HOD', color: 'bg-accent/10 text-accent border-accent/20' },
    { value: 'admin', label: 'Admin', color: 'bg-primary/10 text-primary border-primary/20' },
];

const UserManagement = () => {
    const { users, loading, updateUser, departments } = useAdmin();
    const [search, setSearch] = useState('');
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const navigate = useNavigate();
    const getErrorMessage = (error: unknown) => {
        if (error && typeof error === 'object' && 'code' in error) {
            const formatted = formatFirebaseError(error as any);
            return formatted.description;
        }
        return error instanceof Error ? error.message : "Failed to update user.";
    };

    const filteredUsers = users.filter(user =>
        user.name.toLowerCase().includes(search.toLowerCase()) ||
        user.email.toLowerCase().includes(search.toLowerCase()) ||
        user.department.toLowerCase().includes(search.toLowerCase()) ||
        (user.sinNumber && user.sinNumber.toLowerCase().includes(search.toLowerCase()))
    );

    const handleEditInit = (user: User) => {
        setEditingUser({ ...user });
        setIsDialogOpen(true);
    };

    const handleUpdate = async () => {
        if (!editingUser) return;

        setIsSubmitting(true);
        try {
            await updateUser(editingUser.uid, editingUser);
            toast.success("User Updated", {
                description: "User details have been updated successfully.",
            });
            setIsDialogOpen(false);
        } catch (error: unknown) {
            toast.error("Error", {
                description: getErrorMessage(error),
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    const getRoleColor = (role: string) => {
        return roles.find(r => r.value === role)?.color || 'bg-secondary';
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto pb-8">
            <button
                onClick={() => navigate(-1)}
                className="flex items-center gap-2 text-muted-foreground hover:text-foreground mb-4 transition-colors"
            >
                <ArrowLeft className="h-4 w-4" />
                Back
            </button>

            <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                    <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl gradient-primary">
                        <Users className="h-5 w-5 text-primary-foreground" />
                    </div>
                    <div>
                        <h1 className="text-xl font-bold">User Management</h1>
                        <p className="text-sm text-muted-foreground">{users.length} registered users</p>
                    </div>
                </div>
            </div>

            <div className="relative mb-6">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                    placeholder="Search by name, email, SIN or department..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-10 h-11"
                />
            </div>

            {filteredUsers.length === 0 ? (
                <Card>
                    <CardContent className="p-8 text-center text-muted-foreground">
                        <Users className="h-12 w-12 mx-auto mb-3 opacity-20" />
                        <p>No users found matching your search.</p>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-4">
                    {filteredUsers.map((user, index) => (
                        <Card
                            key={user.uid}
                            className="group hover:border-primary/50 transition-colors animate-slide-up"
                            style={{ animationDelay: `${index * 50}ms` }}
                        >
                            <CardContent className="p-4">
                                <div className="flex items-start justify-between gap-4">
                                    <div className="flex-1">
                                        <div className="flex items-center gap-2 mb-1">
                                            <h3 className="font-semibold text-lg">{user.name}</h3>
                                            <Badge className={cn("capitalize text-[10px] h-5", getRoleColor(user.role))}>
                                                {user.role === 'teacher' ? 'Advisor' : user.role}
                                            </Badge>
                                        </div>
                                        <div className="space-y-1">
                                            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                                                <Mail className="h-3.5 w-3.5" />
                                                {user.email}
                                            </div>
                                            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                                                <Building className="h-3.5 w-3.5" />
                                                {user.department} {user.year && `• Year ${user.year}`}
                                            </div>
                                            {user.sinNumber && (
                                                <div className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded w-fit text-muted-foreground">
                                                    SIN: {user.sinNumber}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleEditInit(user)}
                                        className="opacity-0 group-hover:opacity-100 transition-opacity"
                                    >
                                        <Edit2 className="h-4 w-4 mr-2" />
                                        Edit
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            {/* Edit User Dialog */}
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                        <DialogTitle>Edit User Details</DialogTitle>
                    </DialogHeader>

                    {editingUser && (
                        <div className="grid gap-4 py-4">
                            <div className="grid gap-2">
                                <Label htmlFor="name">Full Name</Label>
                                <Input
                                    id="name"
                                    value={editingUser.name}
                                    onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                                />
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="role">System Role</Label>
                                <Select
                                    value={editingUser.role}
                                    onValueChange={(val: UserRole) => setEditingUser({ ...editingUser, role: val })}
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Select role" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {roles.map(role => (
                                            <SelectItem key={role.value} value={role.value}>
                                                {role.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="dept">Department</Label>
                                <Select
                                    value={editingUser.department}
                                    onValueChange={(val) => setEditingUser({ ...editingUser, department: val })}
                                >
                                    <SelectTrigger>
                                        <SelectValue placeholder="Select department" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {departments.map(dept => (
                                            <SelectItem key={dept.id} value={dept.name}>
                                                {dept.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            {editingUser.role === 'student' && (
                                <>
                                    <div className="grid gap-2">
                                        <Label htmlFor="year">Year / Grade</Label>
                                        <Input
                                            id="year"
                                            value={editingUser.year || ''}
                                            onChange={(e) => setEditingUser({ ...editingUser, year: e.target.value })}
                                        />
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="sinNumber">SIN / Register Number</Label>
                                        <Input
                                            id="sinNumber"
                                            value={editingUser.sinNumber || ''}
                                            onChange={(e) => setEditingUser({ ...editingUser, sinNumber: e.target.value })}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button variant="ghost" onClick={() => setIsDialogOpen(false)} disabled={isSubmitting}>
                            Cancel
                        </Button>
                        <Button onClick={handleUpdate} disabled={isSubmitting}>
                            {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Check className="h-4 w-4 mr-2" />}
                            Save Changes
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default UserManagement;
