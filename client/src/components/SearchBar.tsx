import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Search, X, Loader2 } from "lucide-react";
import { Token } from "@shared/schema";
import { cn } from "@/lib/utils";

interface SearchBarProps {
  onSearchResults?: (results: Token[]) => void;
  onClearSearch?: () => void;
  placeholder?: string;
  className?: string;
}

interface SearchResult {
  tokens: Token[];
  isSearchActive: boolean;
  searchQuery: string;
}

export default function SearchBar({ 
  onSearchResults, 
  onClearSearch, 
  placeholder = "Search by contract address or token name...",
  className 
}: SearchBarProps) {
  const [query, setQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Token[]>([]);
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Debounce search to avoid excessive API calls
  useEffect(() => {
    if (!query.trim()) {
      setSearchResults([]);
      setIsSearchActive(false);
      onClearSearch?.();
      return;
    }

    const timeoutId = setTimeout(async () => {
      await performSearch(query);
    }, 500);

    return () => clearTimeout(timeoutId);
  }, [query, onClearSearch, onSearchResults]);

  const performSearch = async (searchQuery: string) => {
    if (!searchQuery.trim()) return;
    
    setIsSearching(true);
    setError(null);
    
    try {
      const response = await fetch(`/api/tokens/search?q=${encodeURIComponent(searchQuery)}`);
      if (!response.ok) {
        throw new Error('Search request failed');
      }
      
      const results = await response.json();
      setSearchResults(results);
      setIsSearchActive(true);
      onSearchResults?.(results);
    } catch (err) {
      setError('Search failed. Please try again.');
      setSearchResults([]);
      setIsSearchActive(false);
      console.error('Search error:', err);
    } finally {
      setIsSearching(false);
    }
  };

  const clearSearch = () => {
    setQuery("");
    setSearchResults([]);
    setIsSearchActive(false);
    setError(null);
    onClearSearch?.();
  };

  const isValidContractAddress = (address: string) => {
    // Basic Ethereum address validation (0x + 40 hex characters)
    return /^0x[a-fA-F0-9]{40}$/.test(address);
  };

  const getSearchHint = () => {
    if (!query.trim()) return null;
    
    if (isValidContractAddress(query)) {
      return "Contract address";
    } else {
      return "Token name/symbol";
    }
  };

  return (
    <div className={cn("relative w-full", className)}>
      <Card className="p-4">
        <div className="flex items-center space-x-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                className="pl-10 pr-10"
                data-testid="search-input"
              />
              {query && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="absolute right-1 top-1/2 transform -translate-y-1/2 h-8 w-8 p-0 hover:bg-muted"
                  onClick={clearSearch}
                  data-testid="clear-search"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
          
          {/* Search Status */}
          <div className="flex items-center space-x-2">
            {isSearching && (
              <div className="flex items-center space-x-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-sm">Searching...</span>
              </div>
            )}
            
            {/* Search Hint Badge */}
            {getSearchHint() && !isSearching && (
              <Badge variant="outline" className="text-xs">
                {getSearchHint()}
              </Badge>
            )}
          </div>
        </div>

        {/* Search Results Summary */}
        {isSearchActive && !isSearching && (
          <div className="mt-3 pt-3 border-t border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Search className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">
                  Search Results
                </span>
                <Badge variant="secondary" className="text-xs">
                  {searchResults.length} {searchResults.length === 1 ? 'token' : 'tokens'} found
                </Badge>
              </div>
              
              {query && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearSearch}
                  className="text-xs"
                  data-testid="clear-results"
                >
                  Show All Tokens
                </Button>
              )}
            </div>
            
            {/* Search Query Display */}
            <div className="mt-2">
              <span className="text-xs text-muted-foreground">
                Showing results for: <span className="font-mono bg-muted px-1 rounded">{query}</span>
              </span>
            </div>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="mt-3 pt-3 border-t border-border">
            <div className="flex items-center space-x-2 text-destructive">
              <X className="h-4 w-4" />
              <span className="text-sm">{error}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => performSearch(query)}
                className="ml-auto text-xs"
              >
                Retry
              </Button>
            </div>
          </div>
        )}

        {/* No Results Message */}
        {isSearchActive && !isSearching && searchResults.length === 0 && !error && (
          <div className="mt-3 pt-3 border-t border-border">
            <div className="text-center text-muted-foreground">
              <Search className="h-6 w-6 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No tokens found for "{query}"</p>
              <p className="text-xs mt-1">Try searching by:</p>
              <div className="flex justify-center space-x-2 mt-2">
                <Badge variant="outline" className="text-xs">Contract Address</Badge>
                <Badge variant="outline" className="text-xs">Token Name</Badge>
                <Badge variant="outline" className="text-xs">Token Symbol</Badge>
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}